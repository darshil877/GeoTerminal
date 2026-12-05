import { useEffect } from "react";
import { X } from "lucide-react";
import type { CountryMetric, MetaResponse } from "../types/api";

interface MethodologyDrawerProps {
  open: boolean;
  meta: MetaResponse | null;
  activeMetric: CountryMetric | null;
  onClose: () => void;
}

export default function MethodologyDrawer({
  open,
  meta,
  activeMetric,
  onClose,
}: MethodologyDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Methodology and Data Sources"
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-xl flex-col border-l border-slate-700 bg-[#0b101d] text-slate-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <h2 className="text-sm font-bold tracking-wider text-white uppercase">
            Methodology, Sources &amp; Attribution
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close methodology drawer"
            className="cursor-pointer rounded-md border border-slate-700 p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs leading-relaxed">
          <section className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-amber-200">
            <h3 className="font-semibold text-amber-100">Temporal Discrepancy</h3>
            <p className="mt-1">
              {meta?.temporal_discrepancy_note ||
                "Annual UN Comtrade trade values are historical calendar-year totals and do not reflect current IMF PortWatch shipping flows."}
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-xs font-bold tracking-wider text-cyan-300 uppercase">
              Data Sources &amp; Retrieval Dates
            </h3>
            <ul className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
              <li>
                <span className="font-semibold text-white">UN Comtrade API v1 (HS Annual Imports):</span>{" "}
                Authenticated endpoint, excluding duplicate breakdown rows (keeping{" "}
                <code>partner2Code=0, motCode=0, customsCode=C00</code>) and aggregate partner codes.
                Partner reference retrieved:{" "}
                <span className="font-mono text-slate-300">
                  {meta?.sources.comtrade.partner_areas_retrieved_at || "—"}
                </span>
              </li>
              <li>
                <span className="font-semibold text-white">World Bank Indicators API (NY.GDP.MKTP.CD):</span>{" "}
                GDP in current USD matched to the exact same <code>trade_year</code> (no fallback to 1).
                Retrieved:{" "}
                <span className="font-mono text-slate-300">
                  {meta?.sources.worldbank.gdp_retrieved_at || "—"}
                </span>
              </li>
              <li>
                <span className="font-semibold text-white">IMF PortWatch (ArcGIS FeatureServer):</span>{" "}
                Daily AIS-derived chokepoint vessel transits and capacity across 28 chokepoints.
                Latest observation:{" "}
                <span className="font-mono text-slate-300">
                  {meta?.sources.portwatch.latest_observation_date || "—"}
                </span>
                ; baseline:{" "}
                <span className="font-mono text-slate-300">
                  {meta?.sources.portwatch.baseline_period.start}..
                  {meta?.sources.portwatch.baseline_period.end}
                </span>{" "}
                (pre-Red Sea crisis 2023 reference).
              </li>
              <li>
                <span className="font-semibold text-white">Basemap:</span> CARTO Dark Matter &copy; OpenStreetMap contributors &copy; CARTO.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-xs font-bold tracking-wider text-cyan-300 uppercase">
              HHI &amp; Coverage Threshold (95%)
            </h3>
            <p className="text-slate-300">
              Partner shares equal <code>partner_value / World_total</code>, with any remainder shown
              explicitly as <strong>Undisclosed / unspecified</strong>. Because confidential or
              aggregate partner reporting (e.g., <code>Areas, nes</code>) distorts concentration,
              HHI is computed over named bilateral partners <strong>only when named partner coverage is &ge; 95%</strong>; below 95%, HHI is marked <em>HHI unavailable</em>.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-xs font-bold tracking-wider text-cyan-300 uppercase">
              Modelled Route Exposure
            </h3>
            <p className="text-slate-300">
              {meta?.route_methodology_note ||
                "Trade statistics do not record vessel routes. Mapped corridors are commodity-aware modelled estimates; pairs with multiple plausible routes are flagged as alternatives without double-counting 100% into every chokepoint; unmapped pairs are labelled Unknown."}
            </p>
          </section>

          {activeMetric && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-bold tracking-wider text-cyan-300 uppercase">
                Composite Risk Formula ({activeMetric.iso3} · {activeMetric.trade_year})
              </h3>
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-cyan-200">
                {activeMetric.composite_risk.formula}
              </div>
              <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[10px] text-slate-300">
                {JSON.stringify(
                  {
                    status: activeMetric.composite_risk.status,
                    score: activeMetric.composite_risk.score,
                    reason: activeMetric.composite_risk.reason,
                    weights: activeMetric.composite_risk.weights,
                    inputs: activeMetric.composite_risk.inputs,
                  },
                  null,
                  2
                )}
              </pre>
            </section>
          )}

          {meta?.ingestion_summary && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-bold tracking-wider text-cyan-300 uppercase">
                Pipeline Ingestion Status Summary
              </h3>
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                {Object.entries(meta.ingestion_summary).map(([st, cnt]) => (
                  <span
                    key={st}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200"
                  >
                    {st}: {cnt}
                  </span>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
