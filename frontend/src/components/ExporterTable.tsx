import { Lock } from "lucide-react";
import type { CountryMetric, TradeFlow } from "../types/api";
import { formatUsd, getRouteStatusStyle } from "../utils/format";

interface ExporterTableProps {
  metric: CountryMetric | null;
  flows: TradeFlow[];
  selectedChokepointName: string | null;
  loading: boolean;
}

export default function ExporterTable({
  metric,
  flows,
  selectedChokepointName,
  loading,
}: ExporterTableProps) {
  if (!metric) return null;

  const isConfidential = metric.status === "confidential_partners";
  const isTrimmed = metric.partner_count > flows.length;

  return (
    <section
      aria-label="Ranked bilateral exporters"
      className="flex flex-col rounded-xl border border-slate-800 bg-[#0c1220]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2.5">
        <div>
          <h3 className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
            Ranked Bilateral Suppliers ({metric.name} · {metric.trade_year})
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Shares computed against World total ({formatUsd(metric.total_imports_usd)})
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px]">
          {isTrimmed ? (
            <span className="rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-cyan-200">
              Top {flows.length} of {metric.partner_count} suppliers
            </span>
          ) : (
            <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-300">
              {flows.length} named suppliers
            </span>
          )}
        </div>
      </div>

      {isConfidential ? (
        <div className="flex items-center gap-2.5 p-4 text-xs text-amber-200">
          <Lock className="h-4 w-4 shrink-0 text-amber-300" />
          <div>
            <span className="font-semibold">Suppliers confidential:</span>{" "}
            {formatUsd(metric.total_imports_usd)} in World imports reported without named bilateral origins.
          </div>
        </div>
      ) : loading ? (
        <div className="p-4 text-xs text-slate-400">Loading supplier flows...</div>
      ) : (
        <div className="max-h-72 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[#0f172a] text-[10px] tracking-wider text-slate-400 uppercase">
              <tr>
                <th className="border-b border-slate-800 px-3 py-2">#</th>
                <th className="border-b border-slate-800 px-3 py-2">Supplier</th>
                <th className="border-b border-slate-800 px-3 py-2 text-right">Value (USD)</th>
                <th className="border-b border-slate-800 px-3 py-2 text-right">World Share</th>
                <th className="border-b border-slate-800 px-3 py-2">Route &amp; Chokepoints</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {flows.map((flow, idx) => {
                const routeStyle = getRouteStatusStyle(flow.route_status);
                const matchesChokepoint =
                  selectedChokepointName &&
                  (flow.chokepoints.includes(selectedChokepointName) ||
                    flow.alternative_routes.some((alt) =>
                      alt.includes(selectedChokepointName)
                    ));

                return (
                  <tr
                    key={`${flow.exporter_iso3}-${idx}`}
                    className={
                      matchesChokepoint
                        ? "bg-cyan-500/10"
                        : "hover:bg-slate-900/60"
                    }
                  >
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-white">
                        {flow.exporter_name}{" "}
                        <span className="font-mono text-[10px] text-slate-400">
                          ({flow.exporter_iso3})
                        </span>
                      </div>
                      {flow.exporter_lat == null && (
                        <div className="text-[10px] text-slate-400">
                          No map coordinates
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-200">
                      {formatUsd(flow.value_usd)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-300">
                      {flow.share_pct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${routeStyle.badgeClass}`}
                          title={flow.assumption_note}
                        >
                          {flow.route_label}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          [{flow.transport_mode}]
                        </span>
                        {flow.chokepoints.map((cp) => (
                          <span
                            key={cp}
                            className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-200"
                          >
                            {cp}
                          </span>
                        ))}
                        {flow.alternative_routes.length > 0 && (
                          <span className="text-[10px] text-violet-200">
                            Alt:{" "}
                            {flow.alternative_routes
                              .map((r) => (r.length ? r.join(" → ") : "Overland/Direct"))
                              .join(" OR ")}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {metric.undisclosed_usd > 0 && (
                <tr className="bg-amber-500/5">
                  <td className="px-3 py-2 font-mono text-[11px] text-amber-300">—</td>
                  <td className="px-3 py-2 font-medium text-amber-200">
                    Undisclosed / unspecified
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-amber-200">
                    {formatUsd(metric.undisclosed_usd)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-amber-300">
                    {metric.undisclosed_share_pct.toFixed(2)}%
                  </td>
                  <td className="px-3 py-2 text-[11px] text-amber-200/80">
                    Confidential or aggregate partner codes excluded from HHI
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
