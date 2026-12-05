import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AttributionControl,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { ArcLayer, ScatterplotLayer } from "@deck.gl/layers";
import {
  AlertCircle,
  AlertTriangle,
  Anchor,
  Globe2,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { validateTradeNetwork } from "./tradeSchema.js";

setWorkerUrl(workerUrl);

const DARK_MAP_STYLE =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

function getRiskLabel(hhi) {
  if (hhi >= 2500) {
    return {
      label: "HIGH CONCENTRATION",
      color: "text-rose-300 bg-rose-500/15 border-rose-500/40",
    };
  }
  if (hhi >= 1500) {
    return {
      label: "MODERATE RISK",
      color: "text-amber-300 bg-amber-500/15 border-amber-500/40",
    };
  }
  return {
    label: "DIVERSIFIED",
    color: "text-emerald-300 bg-emerald-500/15 border-emerald-500/40",
  };
}

function formatUsd(val) {
  if (val == null || Number.isNaN(val)) return "No data";
  if (val === 0) return "$0";
  if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
  if (val >= 1e6) return `$${(val / 1e6).toFixed(1)}M`;
  return `$${Number(val).toLocaleString()}`;
}

export default function App() {
  const [dataset, setDataset] = useState(null);
  const [selectedCmd, setSelectedCmd] = useState("");
  const [selectedIso3, setSelectedIso3] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mapError, setMapError] = useState("");

  const [reloadNonce, setReloadNonce] = useState(0);

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const overlayRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/trade_network.json", { signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} loading /trade_network.json`);
        }
        return res.json();
      })
      .then((raw) => {
        const validated = validateTradeNetwork(raw);
        setDataset(validated);
        const cmdKeys = Object.keys(validated.commodities);
        if (cmdKeys.length > 0) {
          const firstCmd = cmdKeys[0];
          setSelectedCmd(firstCmd);
          const firstCountries = validated.commodities[firstCmd]?.countries || [];
          setSelectedIso3(firstCountries[0]?.iso3 || "");
        } else {
          setSelectedCmd("");
          setSelectedIso3("");
        }
        setError("");
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reloadNonce]);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setError("");
    setReloadNonce((n) => n + 1);
  }, []);

  const currentCommodity = useMemo(() => {
    if (!dataset || !selectedCmd) return null;
    return dataset.commodities[selectedCmd] || null;
  }, [dataset, selectedCmd]);

  const countriesList = useMemo(() => {
    return currentCommodity?.countries || [];
  }, [currentCommodity]);

  const activeCountry = useMemo(() => {
    if (countriesList.length === 0) return null;
    return (
      countriesList.find((c) => c.iso3 === selectedIso3) || countriesList[0]
    );
  }, [countriesList, selectedIso3]);

  const filteredArcs = useMemo(() => {
    if (!dataset || !selectedCmd) return [];
    const targetImporter = activeCountry?.iso3 || selectedIso3;
    return dataset.arcs.filter((arc) => {
      if (arc.commodity_code !== selectedCmd) return false;
      if (targetImporter) return arc.importer === targetImporter;
      return true;
    });
  }, [dataset, selectedCmd, activeCountry, selectedIso3]);

  const deckLayers = useMemo(() => {
    const nodes = [];
    const seen = new Set();

    for (const arc of filteredArcs) {
      if (!seen.has(`exp-${arc.exporter}`)) {
        seen.add(`exp-${arc.exporter}`);
        nodes.push({ iso3: arc.exporter, coords: arc.source, role: "Exporter" });
      }
      if (!seen.has(`imp-${arc.importer}`)) {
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

    return [arcLayer, nodeLayer];
  }, [filteredArcs]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    let disposed = false;

    const map = new MapLibreMap({
      container: mapContainerRef.current,
      style: DARK_MAP_STYLE,
      center: [45, 22],
      zoom: 1.65,
      pitch: 28,
      attributionControl: false,
    });

    map.addControl(new AttributionControl({ compact: false }), "bottom-right");
    map.addControl(new NavigationControl(), "top-right");

    const overlay = new MapboxOverlay({
      layers: [],
    });
    map.addControl(overlay);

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

  useEffect(() => {
    if (!overlayRef.current) return;
    overlayRef.current.setProps({ layers: deckLayers });
  }, [deckLayers]);

  const riskBadge = getRiskLabel(activeCountry?.hhi_score ?? 0);
  const commodityEntries = dataset ? Object.entries(dataset.commodities) : [];

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#090d16] text-slate-100">
      {/* Top Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0b101d] px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-400">
            <Globe2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-bold tracking-wider text-white uppercase">
                GeoTerminal
              </h1>
              <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                PHASE 1 STABLE
              </span>
              <span
                className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300"
                title="Pipeline data has not yet been verified against live source APIs"
              >
                Unverified prototype data
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Bilateral Supply Concentration (HHI) &amp; Maritime Chokepoint Telemetry
            </p>
          </div>
        </div>

        {/* Commodity Selector */}
        {commodityEntries.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Layers className="mr-1 h-4 w-4 text-slate-400" />
            {commodityEntries.map(([code, cmd]) => {
              const active = code === selectedCmd;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    setSelectedCmd(code);
                    const nextCountries = cmd.countries || [];
                    if (
                      nextCountries.length > 0 &&
                      !nextCountries.some((c) => c.iso3 === selectedIso3)
                    ) {
                      setSelectedIso3(nextCountries[0].iso3);
                    }
                  }}
                  className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                      : "border-slate-800 bg-slate-900/80 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  {cmd.sector}: {cmd.name.split(" (")[0]}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Main 3-Pane Workspace */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left Rail: Importer Ranking */}
        <aside className="flex max-h-56 shrink-0 flex-col border-b border-slate-800 bg-[#0c1220] lg:max-h-none lg:w-72 lg:border-r lg:border-b-0">
          <div className="border-b border-slate-800 px-4 py-2.5">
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

          <div className="flex-1 space-y-1.5 overflow-y-auto p-2">
            {loading && (
              <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs text-slate-300">
                <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                Loading trade network data...
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  Data load / validation error
                </div>
                <p className="mt-1 break-words font-mono text-[11px] text-rose-200/90">
                  {error}
                </p>
                <button
                  type="button"
                  onClick={handleRetry}
                  className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded border border-rose-400/40 bg-rose-500/20 px-2 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              </div>
            )}

            {!loading && !error && countriesList.length === 0 && (
              <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400">
                No importer country records available for this commodity.
              </div>
            )}

            {!loading &&
              !error &&
              countriesList.map((c) => {
                const isSelected = activeCountry?.iso3 === c.iso3;
                return (
                  <button
                    key={c.iso3}
                    type="button"
                    onClick={() => setSelectedIso3(c.iso3)}
                    className={`w-full cursor-pointer rounded-lg border p-2.5 text-left transition ${
                      isSelected
                        ? "border-cyan-500/60 bg-cyan-500/15"
                        : "border-slate-800/80 bg-slate-900/50 hover:border-slate-700"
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
                        HHI {c.hhi_score}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                      <span>Imports: {formatUsd(c.total_imports_usd)}</span>
                      <span>GDP: {c.import_to_gdp_pct}%</span>
                    </div>
                  </button>
                );
              })}
          </div>
        </aside>

        {/* Center Map */}
        <main className="relative min-h-[380px] flex-1 bg-[#090d16]">
          <div
            ref={mapContainerRef}
            className="h-full w-full"
            aria-label="Global maritime trade routes map"
          />

          {mapError && (
            <div className="pointer-events-auto absolute top-3 left-3 z-10 max-w-sm rounded-lg border border-amber-500/40 bg-[#0c1220]/95 px-3 py-2 text-xs text-amber-200 shadow-lg">
              Map warning: {mapError}
            </div>
          )}

          {!loading && !error && activeCountry && filteredArcs.length === 0 && (
            <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-lg border border-slate-700 bg-[#0c1220]/90 px-3 py-2 text-xs text-slate-300 shadow">
              No mapped supplier arcs for {activeCountry.name} ({activeCountry.iso3}) in{" "}
              {currentCommodity?.name}.
            </div>
          )}
        </main>

        {/* Right Inspector: Selected Country & Chokepoints */}
        <aside className="flex max-h-64 shrink-0 flex-col border-t border-slate-800 bg-[#0c1220] lg:max-h-none lg:w-80 lg:border-t-0 lg:border-l">
          {activeCountry ? (
            <>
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
                    {activeCountry.hhi_score}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                  <div className="flex items-center gap-1 text-[10px] text-slate-400 uppercase">
                    <AlertTriangle className="h-3 w-3 text-amber-400" />
                    Import / GDP
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold text-white">
                    {activeCountry.import_to_gdp_pct}%
                  </div>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-300 uppercase">
                  <Anchor className="h-3.5 w-3.5 text-cyan-400" />
                  Top Suppliers &amp; Chokepoints
                </div>

                {activeCountry.top_suppliers.length === 0 ? (
                  <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400">
                    No data — no bilateral suppliers mapped within the current reporter set.
                  </div>
                ) : (
                  activeCountry.top_suppliers.map((sup, idx) => (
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
                        {sup.chokepoints.map((cp) => (
                          <span
                            key={cp}
                            className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-200"
                          >
                            {cp}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-4 text-center text-xs text-slate-400">
              {loading
                ? "Loading country inspector..."
                : error
                  ? "Inspector unavailable due to data error."
                  : "Select an importing country to inspect supplier exposure."}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
