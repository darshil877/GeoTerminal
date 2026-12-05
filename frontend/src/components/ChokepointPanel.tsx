import { Anchor, Compass, X } from "lucide-react";
import type { Chokepoint, CountryMetric } from "../types/api";
import { getDisruptionSeverity } from "../utils/format";

interface ChokepointPanelProps {
  metric: CountryMetric | null;
  chokepoints: Chokepoint[];
  selectedPortId: string;
  selectedChokepointDetail: Chokepoint | null;
  onSelectChokepoint: (portid: string) => void;
}

export default function ChokepointPanel({
  metric,
  chokepoints,
  selectedPortId,
  selectedChokepointDetail,
  onSelectChokepoint,
}: ChokepointPanelProps) {
  const selectedCp =
    selectedChokepointDetail ||
    chokepoints.find((c) => c.portid === selectedPortId) ||
    null;

  return (
    <aside
      aria-label="Route exposure and maritime chokepoints"
      className="flex flex-col border-t border-slate-800 bg-[#0c1220] lg:w-88 lg:shrink-0 lg:border-t-0 lg:border-l"
    >
      {/* Route Coverage Breakdown (Beside Chokepoints) */}
      <div className="border-b border-slate-800 p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-200 uppercase">
          <Compass className="h-3.5 w-3.5 text-cyan-400" />
          Route Coverage (% of World Value)
        </div>

        {metric ? (
          <div className="mt-2 space-y-2">
            {/* Stacked visual bar — Unknown/Undisclosed are slate/amber, NEVER green/low-risk */}
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-900 ring-1 ring-slate-700">
              {metric.mapped_route_pct > 0 && (
                <div
                  style={{ width: `${Math.min(100, metric.mapped_route_pct)}%` }}
                  className="bg-cyan-400"
                  title={`Mapped: ${metric.mapped_route_pct}%`}
                />
              )}
              {metric.alternative_route_pct > 0 && (
                <div
                  style={{ width: `${Math.min(100, metric.alternative_route_pct)}%` }}
                  className="bg-violet-400"
                  title={`Alternative routes: ${metric.alternative_route_pct}%`}
                />
              )}
              {metric.unknown_route_pct > 0 && (
                <div
                  style={{ width: `${Math.min(100, metric.unknown_route_pct)}%` }}
                  className="bg-slate-500"
                  title={`Unknown route: ${metric.unknown_route_pct}%`}
                />
              )}
              {metric.undisclosed_share_pct > 0 && (
                <div
                  style={{ width: `${Math.min(100, metric.undisclosed_share_pct)}%` }}
                  className="bg-amber-500/80"
                  title={`Undisclosed partners: ${metric.undisclosed_share_pct}%`}
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-cyan-200">
                Mapped: <span className="font-mono font-semibold">{metric.mapped_route_pct.toFixed(1)}%</span>
              </div>
              <div className="rounded border border-violet-500/30 bg-violet-500/10 px-2 py-1 text-violet-200">
                Alternative: <span className="font-mono font-semibold">{metric.alternative_route_pct.toFixed(1)}%</span>
              </div>
              <div className="rounded border border-amber-500/40 bg-slate-800 px-2 py-1 text-amber-200">
                Unknown: <span className="font-mono font-semibold">{metric.unknown_route_pct.toFixed(1)}%</span>
              </div>
              <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-amber-200">
                Undisclosed: <span className="font-mono font-semibold">{metric.undisclosed_share_pct.toFixed(1)}%</span>
              </div>
            </div>
            <p className="text-[10px] text-slate-400">
              All mapped corridors are modelled estimates. Unknown or undisclosed routes carry unmeasured transit exposure, never zero risk.
            </p>
          </div>
        ) : (
          <p className="mt-1.5 text-[11px] text-slate-400">
            Select a country with reported imports to inspect route coverage.
          </p>
        )}
      </div>

      {/* Selected Chokepoint Detail + 30d Bars */}
      {selectedCp && (
        <div className="border-b border-slate-800 bg-slate-900/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white">{selectedCp.portname}</span>
            <button
              type="button"
              onClick={() => onSelectChokepoint("")}
              aria-label="Clear selected chokepoint"
              className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
            7d ({selectedCp.disruption.latest_7d_start}..{selectedCp.disruption.latest_7d_end}) vs Base ({selectedCp.disruption.baseline_start}..{selectedCp.disruption.baseline_end})
          </p>
          {selectedCp.daily && selectedCp.daily.length > 0 && (
            <div className="mt-2">
              <div className="flex h-10 items-end gap-0.5" aria-label="30-day daily transit trend">
                {(() => {
                  const maxVal = Math.max(
                    1,
                    ...selectedCp.daily.map((d) => d.n_total || 0)
                  );
                  return selectedCp.daily.map((d) => {
                    const h = Math.max(6, Math.round(((d.n_total || 0) / maxVal) * 100));
                    return (
                      <div
                        key={d.date}
                        style={{ height: `${h}%` }}
                        title={`${d.date}: ${d.n_total ?? "N/A"} transits`}
                        className="flex-1 rounded-t bg-cyan-400/75 hover:bg-cyan-300"
                      />
                    );
                  });
                })()}
              </div>
              <div className="mt-1 flex justify-between font-mono text-[9px] text-slate-400">
                <span>{selectedCp.daily[0]?.date}</span>
                <span>{selectedCp.daily[selectedCp.daily.length - 1]?.date}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Chokepoint List */}
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-200 uppercase">
          <Anchor className="h-3.5 w-3.5 text-cyan-400" />
          IMF PortWatch Chokepoints ({chokepoints.length})
        </span>
      </div>

      <div className="max-h-80 flex-1 space-y-1.5 overflow-y-auto p-2 lg:max-h-none">
        {chokepoints.map((cp) => {
          const sev = getDisruptionSeverity(
            cp.disruption.pct_change,
            cp.disruption.status
          );
          const isSelected = cp.portid === selectedPortId;

          return (
            <button
              key={cp.portid}
              type="button"
              onClick={() => onSelectChokepoint(isSelected ? "" : cp.portid)}
              className={`w-full cursor-pointer rounded-lg border p-2 text-left transition focus:ring-2 focus:ring-cyan-400 focus:outline-none ${
                isSelected
                  ? "border-cyan-400 bg-cyan-500/15"
                  : "border-slate-800/80 bg-slate-900/50 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-xs font-semibold text-white">
                  {cp.portname}
                </span>
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${sev.badgeClass}`}
                >
                  {sev.label}
                </span>
              </div>

              <div className="mt-1 flex items-center justify-between font-mono text-[11px]">
                <span className="text-slate-300">
                  7d: {cp.disruption.latest_7d_avg_transits?.toFixed(1) ?? "—"}/d · Base:{" "}
                  {cp.disruption.baseline_avg_transits?.toFixed(1) ?? "—"}/d
                </span>
                <span
                  className={
                    (cp.disruption.pct_change ?? 0) <= -10
                      ? "font-bold text-rose-300"
                      : "text-slate-300"
                  }
                >
                  {cp.disruption.pct_change != null
                    ? `${cp.disruption.pct_change > 0 ? "+" : ""}${cp.disruption.pct_change.toFixed(1)}%`
                    : "No data"}
                </span>
              </div>
              <div className="mt-0.5 font-mono text-[9px] text-slate-400">
                {cp.disruption.latest_7d_start}..{cp.disruption.latest_7d_end} vs{" "}
                {cp.disruption.baseline_start}..{cp.disruption.baseline_end}
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
