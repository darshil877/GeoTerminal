import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { ArcLayer, ScatterplotLayer } from "@deck.gl/layers";
import {
  Globe2,
  ShieldAlert,
  Anchor,
  Layers,
  TrendingUp,
  AlertTriangle,
} from "lucide-react";

const DARK_MAP_STYLE =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

function getRiskLabel(hhi) {
  if (hhi >= 2500) {
    return {
      label: "HIGH CONCENTRATION",
      color: "text-rose-400 bg-rose-500/15 border-rose-500/30",
    };
  }
  if (hhi >= 1500) {
    return {
      label: "MODERATE RISK",
      color: "text-amber-400 bg-amber-500/15 border-amber-500/30",
    };
  }
  return {
    label: "DIVERSIFIED",
    color: "text-emerald-400 bg-emerald-500/15 border-emerald-500/30",
  };
}

function formatUsd(val) {
  if (!val) return "$0";
  if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
  if (val >= 1e6) return `$${(val / 1e6).toFixed(1)}M`;
  return `$${Number(val).toLocaleString()}`;
}

export default function App() {
  const [dataset, setDataset] = useState(null);
  const [selectedCmd, setSelectedCmd] = useState("");
  const [selectedIso3, setSelectedIso3] = useState("");
  const [error, setError] = useState("");

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const overlayRef = useRef(null);

  useEffect(() => {
    fetch("/trade_network.json")
      .then((res) => {
        if (!res.ok) throw new Error("Could not load /trade_network.json");
        return res.json();
      })
      .then((data) => {
        setDataset(data);
        const cmdKeys = Object.keys(data?.commodities || {});
        if (cmdKeys.length > 0) {
          const firstCmd = cmdKeys[0];
          setSelectedCmd(firstCmd);
          const firstCountries = data.commodities[firstCmd]?.countries || [];
          if (firstCountries.length > 0) {
            setSelectedIso3(firstCountries[0].iso3 || "");
          }
        }
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: DARK_MAP_STYLE,
      center: [45, 22],
      zoom: 1.65,
      pitch: 28,
    });

    const overlay = new MapboxOverlay({ layers: [] });
    map.addControl(overlay);
    map.addControl(new maplibregl.NavigationControl(), "bottom-right");

    mapRef.current = map;
    overlayRef.current = overlay;

    return () => {
      overlay.finalize();
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  const currentCommodity = useMemo(() => {
    if (!dataset || !selectedCmd) return null;
    return dataset.commodities?.[selectedCmd] || null;
  }, [dataset, selectedCmd]);

  const countriesList = useMemo(() => {
    return Array.isArray(currentCommodity?.countries)
      ? currentCommodity.countries
      : [];
  }, [currentCommodity]);

  const activeCountry = useMemo(() => {
    if (countriesList.length === 0) return null;
    return (
      countriesList.find((c) => c.iso3 === selectedIso3) || countriesList[0]
    );
  }, [countriesList, selectedIso3]);

  const filteredArcs = useMemo(() => {
    if (!dataset || !selectedCmd || !Array.isArray(dataset.arcs)) return [];
    const targetImporter = activeCountry?.iso3 || selectedIso3;
    return dataset.arcs.filter((arc) => {
      if (arc.commodity_code !== selectedCmd) return false;
      if (targetImporter) return arc.importer === targetImporter;
      return true;
    });
  }, [dataset, selectedCmd, activeCountry, selectedIso3]);

  useEffect(() => {
    if (!overlayRef.current) return;

    const nodes = [];
    const seen = new Set();

    for (const arc of filteredArcs) {
      if (Array.isArray(arc.source) && arc.exporter && !seen.has(`exp-${arc.exporter}`)) {
        seen.add(`exp-${arc.exporter}`);
        nodes.push({ iso3: arc.exporter, coords: arc.source, role: "Exporter" });
      }
      if (Array.isArray(arc.target) && arc.importer && !seen.has(`imp-${arc.importer}`)) {
        seen.add(`imp-${arc.importer}`);
        nodes.push({ iso3: arc.importer, coords: arc.target, role: "Importer" });
      }
    }

    const arcLayer = new ArcLayer({
      id: "geoterminal-trade-arcs",
      data: filteredArcs,
      getSourcePosition: (d) => d.source,
      getTargetPosition: (d) => d.target,
      getSourceColor: [56, 189, 248, 220],
      getTargetColor: (d) =>
        d.importer_hhi >= 2500 ? [244, 63, 94, 230] : [52, 211, 153, 220],
      getWidth: (d) => Math.max(2, Math.min(10, (d.share_pct || 5) / 6)),
      pickable: true,
    });

    const nodeLayer = new ScatterplotLayer({
      id: "geoterminal-nodes",
      data: nodes,
      getPosition: (d) => d.coords,
      getRadius: (d) => (d.role === "Importer" ? 140000 : 95000),
      getFillColor: (d) =>
        d.role === "Importer" ? [251, 191, 36, 220] : [129, 140, 248, 200],
      pickable: true,
    });

    overlayRef.current.setProps({ layers: [arcLayer, nodeLayer] });
  }, [filteredArcs]);

  const riskBadge = getRiskLabel(activeCountry?.hhi_score || 0);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#090d16] text-slate-100 select-none">
      {/* Full-viewport interactive map */}
      <div ref={mapContainerRef} className="absolute inset-0 h-full w-full" />

      {/* Top Bar */}
      <header className="pointer-events-none absolute top-0 left-0 right-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-[#090d16]/85 px-5 py-3 backdrop-blur-md">
        <div className="pointer-events-auto flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-400">
            <Globe2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-wider text-white uppercase">
                GeoTerminal
              </h1>
              <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                SOVEREIGN RISK v0.1
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Bilateral Supply Concentration (HHI) & Maritime Chokepoint Telemetry
            </p>
          </div>
        </div>

        {/* Commodity Selector */}
        {dataset && (
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <Layers className="mr-1 h-4 w-4 text-slate-400" />
            {Object.entries(dataset.commodities || {}).map(([code, cmd]) => {
              const active = code === selectedCmd;
              return (
                <button
                  key={code}
                  onClick={() => {
                    setSelectedCmd(code);
                    const nextCountries = cmd?.countries || [];
                    if (nextCountries.length > 0 && !nextCountries.some((c) => c.iso3 === selectedIso3)) {
                      setSelectedIso3(nextCountries[0].iso3 || "");
                    }
                  }}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    active
                      ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                      : "border-slate-800 bg-slate-900/80 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  {cmd.sector ? `${cmd.sector}: ` : ""}
                  {(cmd.name || code).split(" (")[0]}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Left Rail: Importer Ranking */}
      <aside className="absolute top-20 left-4 bottom-4 z-10 flex w-72 flex-col rounded-xl border border-slate-800/90 bg-[#0c1220]/90 backdrop-blur-md">
        <div className="border-b border-slate-800 px-4 py-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Importer Exposure
            </span>
            <ShieldAlert className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Ranked by supplier HHI concentration
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error} — ensure <code>public/trade_network.json</code> exists.
            </div>
          )}

          {countriesList.map((c) => {
            const isSelected = activeCountry?.iso3 === c.iso3;
            return (
              <button
                key={c.iso3}
                onClick={() => setSelectedIso3(c.iso3)}
                className={`w-full rounded-lg border p-2.5 text-left transition cursor-pointer ${
                  isSelected
                    ? "border-cyan-500/50 bg-cyan-500/15"
                    : "border-slate-800/70 bg-slate-900/50 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">
                    {c.name}{" "}
                    <span className="font-mono text-[10px] text-slate-400">
                      ({c.iso3})
                    </span>
                  </span>
                  <span className="font-mono text-xs font-bold text-cyan-300">
                    HHI {c.hhi_score ?? "—"}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Imports: {formatUsd(c.total_imports_usd)}</span>
                  <span>GDP: {c.import_to_gdp_pct ?? "—"}%</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Inspector: Selected Country & Chokepoints */}
      {activeCountry && (
        <aside className="absolute top-20 right-4 bottom-4 z-10 flex w-80 flex-col rounded-xl border border-slate-800/90 bg-[#0c1220]/90 backdrop-blur-md">
          <div className="border-b border-slate-800 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">
                {activeCountry.name} ({activeCountry.iso3})
              </h2>
              <span
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${riskBadge.color}`}
              >
                {riskBadge.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {currentCommodity?.name}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 border-b border-slate-800 p-3">
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <div className="flex items-center gap-1 text-[10px] text-slate-400 uppercase">
                <TrendingUp className="h-3 w-3 text-cyan-400" />
                HHI Index
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-white">
                {activeCountry.hhi_score ?? "—"}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <div className="flex items-center gap-1 text-[10px] text-slate-400 uppercase">
                <AlertTriangle className="h-3 w-3 text-amber-400" />
                Import / GDP
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-white">
                {activeCountry.import_to_gdp_pct ?? "—"}%
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-300 uppercase">
              <Anchor className="h-3.5 w-3.5 text-cyan-400" />
              Top Suppliers & Chokepoints
            </div>

            {(activeCountry.top_suppliers || []).map((sup, idx) => (
              <div
                key={`${sup.exporter_iso3}-${idx}`}
                className="rounded-lg border border-slate-800/80 bg-slate-900/60 p-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">
                    {sup.exporter_name} ({sup.exporter_iso3})
                  </span>
                  <span className="font-mono text-xs font-semibold text-emerald-300">
                    {sup.share_pct}%
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Trade Value: {formatUsd(sup.value_usd)}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {(sup.chokepoints || []).map((cp) => (
                    <span
                      key={cp}
                      className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-200"
                    >
                      {cp}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}