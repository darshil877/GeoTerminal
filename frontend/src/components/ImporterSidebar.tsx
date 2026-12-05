import { AlertCircle, Loader2, Lock, RefreshCw, ShieldAlert } from "lucide-react";
import type { CountryMetric, CountryRow, IngestionStatus } from "../types/api";
import { formatUsd, getHhiAssessment } from "../utils/format";

interface ImporterSidebarProps {
  reporters: CountryRow[];
  metrics: CountryMetric[];
  ingestionStatuses: IngestionStatus[];
  selectedImporter: string;
  selectedYearFilter: string;
  loading: boolean;
  error: string;
  onSelectImporter: (iso3: string) => void;
  onRetry: () => void;
}

export default function ImporterSidebar({
  reporters,
  metrics,
  ingestionStatuses,
  selectedImporter,
  selectedYearFilter,
  loading,
  error,
  onSelectImporter,
  onRetry,
}: ImporterSidebarProps) {
  const metricByIso = new Map(metrics.map((m) => [m.iso3, m]));
  const missingReporters = reporters.filter((r) => !metricByIso.has(r.iso3));

  return (
    <aside
      aria-label="Importer ranking"
      className="flex max-h-64 shrink-0 flex-col border-b border-slate-800 bg-[#0c1220] lg:max-h-none lg:w-72 lg:border-r lg:border-b-0"
    >
      <div className="border-b border-slate-800 px-3 py-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
            Importer Ranking
          </span>
          <ShieldAlert className="h-4 w-4 text-amber-400" />
        </div>
        <p className="mt-0.5 text-[11px] text-slate-400">
          Sorted by HHI (reliable ≥95% coverage first)
        </p>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto p-2">
        {loading && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
            Querying D1 API...
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            <div className="flex items-center gap-1.5 font-semibold text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              API Error
            </div>
            <p className="mt-1 break-words font-mono text-[11px]">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded border border-rose-400/40 bg-rose-500/20 px-2 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          </div>
        )}

        {!loading &&
          !error &&
          metrics.map((m) => {
            const isSelected = m.iso3 === selectedImporter;
            const hhiBadge = getHhiAssessment(m.hhi_score, m.hhi_status);
            const isConfidential = m.status === "confidential_partners";
            const yearDiffers =
              selectedYearFilter === "latest" && m.trade_year < 2024;

            return (
              <button
                key={`${m.iso3}-${m.trade_year}`}
                type="button"
                onClick={() => onSelectImporter(m.iso3)}
                className={`w-full cursor-pointer rounded-lg border p-2.5 text-left transition focus:ring-2 focus:ring-cyan-400 focus:outline-none ${
                  isSelected
                    ? "border-cyan-500/70 bg-cyan-500/15"
                    : "border-slate-800/80 bg-slate-900/50 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-xs font-semibold text-white">
                    {m.name}{" "}
                    <span className="font-mono text-[10px] text-slate-400">
                      ({m.iso3})
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${hhiBadge.badgeClass}`}
                  >
                    {hhiBadge.shortTag}
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between text-[11px]">
                  {m.hhi_score != null ? (
                    <span className="font-mono font-bold text-cyan-300">
                      HHI {m.hhi_score.toFixed(0)}
                    </span>
                  ) : isConfidential ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300">
                      <Lock className="h-3 w-3" />
                      Suppliers confidential
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] text-amber-300">
                      HHI unavailable
                    </span>
                  )}

                  <span
                    className={`rounded px-1 py-0.5 font-mono text-[10px] ${
                      yearDiffers
                        ? "border border-amber-500/40 bg-amber-500/10 text-amber-200"
                        : "text-slate-400"
                    }`}
                  >
                    {m.trade_year}
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span>World: {formatUsd(m.total_imports_usd)}</span>
                  <span>Cov: {m.coverage_pct.toFixed(1)}%</span>
                </div>
              </button>
            );
          })}

        {!loading && !error && missingReporters.length > 0 && (
          <div className="pt-2">
            <div className="px-1 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              No Data for {selectedYearFilter === "latest" ? "Selection" : selectedYearFilter}
            </div>
            {missingReporters.map((rep) => {
              const isSelected = rep.iso3 === selectedImporter;
              const statusEntry = ingestionStatuses.find(
                (s) =>
                  s.iso3 === rep.iso3 &&
                  (selectedYearFilter === "latest" ||
                    String(s.year) === selectedYearFilter)
              );
              return (
                <button
                  key={rep.iso3}
                  type="button"
                  onClick={() => onSelectImporter(rep.iso3)}
                  className={`mb-1.5 w-full cursor-pointer rounded-lg border p-2 text-left transition focus:ring-2 focus:ring-cyan-400 focus:outline-none ${
                    isSelected
                      ? "border-amber-500/60 bg-amber-500/10"
                      : "border-slate-800/60 bg-slate-950/60 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-300">
                      {rep.name} ({rep.iso3})
                    </span>
                    <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                      NO DATA
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-slate-400">
                    {statusEntry?.reason || "No reported data for selected year"}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
