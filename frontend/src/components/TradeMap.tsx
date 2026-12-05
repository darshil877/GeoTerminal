import { useEffect, useMemo, useRef, useState } from "react";
import {
  AttributionControl,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { ArcLayer, ScatterplotLayer } from "@deck.gl/layers";
import type { Chokepoint, CountryMetric, TradeFlow } from "../types/api";
import { formatUsd, getDisruptionSeverity } from "../utils/format";

setWorkerUrl(workerUrl);

const DARK_MAP_STYLE =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

interface TradeMapProps {
  metric: CountryMetric | null;
  flows: TradeFlow[];
  chokepoints: Chokepoint[];
  reporterIsoSet: Set<string>;
  selectedPortId: string;
  onSelectImporter: (iso3: string) => void;
  onSelectChokepoint: (portid: string) => void;
}

interface HoverState {
  left: number;
  top: number;
  title: string;
  lines: string[];
}

export default function TradeMap({
  metric,
  flows,
  chokepoints,
  reporterIsoSet,
  selectedPortId,
  onSelectImporter,
  onSelectChokepoint,
}: TradeMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);

  const [hover, setHover] = useState<HoverState | null>(null);
  const [mapError, setMapError] = useState("");
  const [mapReady, setMapReady] = useState(false);

  const mappableFlows = useMemo(
    () =>
      flows.filter(
        (f) =>
          f.exporter_lat != null &&
          f.exporter_lon != null &&
          f.importer_lat != null &&
          f.importer_lon != null
      ),
    [flows]
  );

  useEffect(() => {
    if (!overlayRef.current) return;

    const nodes: Array<{
      iso3: string;
      name: string;
      coords: [number, number];
      role: "Importer" | "Exporter";
    }> = [];
    const seen = new Set<string>();

    for (const f of mappableFlows) {
      if (!seen.has(`exp-${f.exporter_iso3}`)) {
        seen.add(`exp-${f.exporter_iso3}`);
        nodes.push({
          iso3: f.exporter_iso3,
          name: f.exporter_name,
          coords: [f.exporter_lon!, f.exporter_lat!],
          role: "Exporter",
        });
      }
      if (!seen.has(`imp-${f.importer_iso3}`)) {
        seen.add(`imp-${f.importer_iso3}`);
        nodes.push({
          iso3: f.importer_iso3,
          name: f.importer_name,
          coords: [f.importer_lon!, f.importer_lat!],
          role: "Importer",
        });
      }
    }

    const arcLayer = new ArcLayer<TradeFlow>({
      id: "geoterminal-trade-arcs",
      data: mappableFlows,
      getSourcePosition: (d) => [d.exporter_lon!, d.exporter_lat!],
      getTargetPosition: (d) => [d.importer_lon!, d.importer_lat!],
      getSourceColor: (d) => {
        if (d.route_status === "Mapped") return [56, 189, 248, 225];
        if (d.route_status === "Alternative routes") return [167, 139, 250, 215];
        return [148, 163, 184, 185];
      },
      getTargetColor: (d) => {
        if (d.route_status === "Mapped") return [251, 191, 36, 230];
        if (d.route_status === "Alternative routes") return [192, 132, 252, 220];
        return [245, 158, 11, 185];
      },
      getWidth: (d) => {
        const logScaled = d.value_usd > 0 ? Math.log10(d.value_usd) - 5 : 1;
        return Math.max(1.5, Math.min(9, logScaled * 1.4));
      },
      pickable: true,
      onHover: (info) => {
        if (!info.object) {
          setHover(null);
          return;
        }
        const f = info.object;
        const containerWidth = mapContainerRef.current?.clientWidth || 500;
        setHover({
          left: Math.min(info.x + 12, containerWidth - 248),
          top: Math.max(8, info.y - 12),
          title: `${f.exporter_name} (${f.exporter_iso3}) → ${f.importer_iso3}`,
          lines: [
            `Value: ${formatUsd(f.value_usd)} (${f.share_pct.toFixed(2)}% of World)`,
            `Route: ${f.route_label} [${f.transport_mode}]`,
            f.chokepoints.length > 0
              ? `Chokepoints: ${f.chokepoints.join(", ")}`
              : f.alternative_routes.length > 0
                ? `Alternatives: ${f.alternative_routes.map((r: string[]) => r.join(" → ") || "Overland").join(" | ")}`
                : "Chokepoints: Unknown / Unmapped",
          ],
        });
      },
    });

    const nodeLayer = new ScatterplotLayer({
      id: "geoterminal-trade-nodes",
      data: nodes,
      getPosition: (d) => d.coords,
      getRadius: (d) => (d.role === "Importer" ? 130000 : 75000),
      getFillColor: (d) =>
        d.role === "Importer" ? [251, 191, 36, 230] : [56, 189, 248, 200],
      stroked: true,
      getLineColor: [15, 23, 42, 255],
      lineWidthMinPixels: 1,
      pickable: true,
      onHover: (info) => {
        if (!info.object) {
          setHover(null);
          return;
        }
        const n = info.object as (typeof nodes)[number];
        const containerWidth = mapContainerRef.current?.clientWidth || 500;
        setHover({
          left: Math.min(info.x + 12, containerWidth - 248),
          top: Math.max(8, info.y - 12),
          title: `${n.name} (${n.iso3})`,
          lines: [
            `Role: ${n.role}`,
            reporterIsoSet.has(n.iso3)
              ? "Click to focus importer"
              : "Partner exporter only",
          ],
        });
      },
      onClick: (info) => {
        const n = info.object as (typeof nodes)[number] | undefined;
        if (n && reporterIsoSet.has(n.iso3)) {
          onSelectImporter(n.iso3);
        }
      },
    });

    const chokepointLayer = new ScatterplotLayer<Chokepoint>({
      id: "geoterminal-chokepoints",
      data: chokepoints,
      getPosition: (d) => [d.lon, d.lat],
      getRadius: (d) => (d.portid === selectedPortId ? 190000 : 120000),
      radiusMinPixels: 6,
      radiusMaxPixels: 14,
      getFillColor: (d) =>
        getDisruptionSeverity(d.disruption.pct_change, d.disruption.status).markerColor,
      stroked: true,
      getLineColor: (d) =>
        d.portid === selectedPortId ? [255, 255, 255, 255] : [9, 13, 22, 230],
      lineWidthMinPixels: 2,
      pickable: true,
      onHover: (info) => {
        if (!info.object) {
          setHover(null);
          return;
        }
        const cp = info.object;
        const sev = getDisruptionSeverity(cp.disruption.pct_change, cp.disruption.status);
        const containerWidth = mapContainerRef.current?.clientWidth || 500;
        setHover({
          left: Math.min(info.x + 12, containerWidth - 248),
          top: Math.max(8, info.y - 12),
          title: `${cp.portname} [${sev.label}]`,
          lines: [
            `7d avg: ${cp.disruption.latest_7d_avg_transits?.toFixed(1) ?? "—"} /day (${cp.disruption.latest_7d_start}..${cp.disruption.latest_7d_end})`,
            `Base avg: ${cp.disruption.baseline_avg_transits?.toFixed(1) ?? "—"} /day (${cp.disruption.baseline_start}..${cp.disruption.baseline_end})`,
            `Change: ${cp.disruption.pct_change != null ? `${cp.disruption.pct_change > 0 ? "+" : ""}${cp.disruption.pct_change.toFixed(1)}%` : "No data"} · Click to filter`,
          ],
        });
      },
      onClick: (info) => {
        if (info.object) {
          onSelectChokepoint(info.object.portid);
        }
      },
    });

    overlayRef.current.setProps({ layers: [arcLayer, nodeLayer, chokepointLayer] });
  }, [mappableFlows, chokepoints, selectedPortId, reporterIsoSet, onSelectImporter, onSelectChokepoint, mapReady]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    let disposed = false;

    const map = new MapLibreMap({
      renderWorldCopies: false,
      container: mapContainerRef.current,
      style: DARK_MAP_STYLE,
      center: [42, 20],
      zoom: 1.55,
      pitch: 24,
      attributionControl: false,
    });

    map.addControl(new AttributionControl({ compact: false }), "bottom-right");
    map.addControl(new NavigationControl(), "top-right");

    const overlay = new MapboxOverlay({ layers: [] });
    map.addControl(overlay);

    map.on("load", () => {
      if (disposed) return;
      map.resize();
      setMapReady(true);
    });

    map.on("error", (ev) => {
      if (disposed) return;
      const msg = ev?.error?.message;
      if (msg) setMapError(msg);
    });

    mapRef.current = map;
    overlayRef.current = overlay;

    return () => {
      disposed = true;
      if (map.hasControl(overlay)) {
        map.removeControl(overlay);
      }
      overlay.finalize();
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  return (
    <div className="relative h-full w-full bg-[#090d16]">
      <div
        ref={mapContainerRef}
        className="h-full w-full"
        aria-label="Global maritime chokepoints and bilateral trade arcs map"
      />

      {/* Legend */}
      <div className="pointer-events-none absolute bottom-8 left-2 z-10 max-w-xs rounded-lg border border-slate-700/90 bg-[#0b101d]/90 px-2.5 py-1.5 text-[10px] text-slate-200 backdrop-blur-sm sm:bottom-2">
        <div className="font-semibold tracking-wider text-slate-300 uppercase">
          Map Legend
        </div>
        <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-sm bg-cyan-400" />
            Mapped corridor
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-sm bg-violet-400" />
            Alternative routes
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-sm bg-slate-400" />
            Unknown route
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            Severe drop (&le;-35%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Elevated (-10..-35%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            Normal transits
          </span>
        </div>
      </div>

      {/* Confidential / Trimmed Banner */}
      {metric?.status === "confidential_partners" && (
        <div className="pointer-events-none absolute top-3 left-3 z-10 max-w-md rounded-lg border border-amber-500/50 bg-[#0c1220]/95 px-3 py-2 text-xs text-amber-200 shadow-lg">
          Suppliers confidential for {metric.name} ({metric.trade_year}) — World total{" "}
          {formatUsd(metric.total_imports_usd)} shown with 0 invented arcs.
        </div>
      )}

      {metric && metric.status !== "confidential_partners" && metric.partner_count > flows.length && (
        <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-lg border border-cyan-500/40 bg-[#0c1220]/90 px-2.5 py-1.5 font-mono text-[11px] text-cyan-200">
          Arcs showing top {flows.length} of {metric.partner_count} named suppliers
        </div>
      )}

      {mapError && (
        <div className="pointer-events-auto absolute top-12 left-3 z-10 max-w-sm rounded-lg border border-amber-500/40 bg-[#0c1220]/95 px-3 py-2 text-xs text-amber-200">
          Map warning: {mapError}
        </div>
      )}

      {/* Hover Tooltip */}
      {hover && (
        <div
          style={{
            left: hover.left,
            top: hover.top,
          }}
          className="pointer-events-none absolute z-20 w-60 rounded-lg border border-slate-600 bg-[#090d16]/95 p-2.5 text-[11px] text-slate-100 shadow-xl"
        >
          <div className="font-semibold text-white">{hover.title}</div>
          {hover.lines.map((line, i) => (
            <div key={i} className="mt-0.5 text-slate-300">
              {line}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
