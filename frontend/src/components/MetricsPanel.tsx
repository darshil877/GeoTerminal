import { AlertTriangle, Info, Lock, ShieldAlert, TrendingUp } from "lucide-react";
import type { CountryMetric, IngestionStatus } from "../types/api";
import { formatPct, formatUsd, getHhiAssessment } from "../utils/format";

interface MetricsPanelProps {
  metric: CountryMetric | null;
  selectedImporter: string;
  selectedCommodity: string;
  selectedYearFilter: string;
  actualLatestYear?: string;
  missingStatus?: IngestionStatus;
  loading: boolean;
  onSwitchYear: (year: string) => void;
}

export default function MetricsPanel({
  metric,
  selectedImporter,
  selectedCommodity,
  selectedYearFilter,
  actualLatestYear,
  missingStatus,
  loading,
  onSwitchYear,
}: MetricsPanelProps) {
  if (loading && !metric) {
    return (
      <section className="rounded-xl border border-slate-800 bg-[#0c1220] p-4 text-xs text-slate-400">
        Loading importer metrics...
      </section>
    );
  }

  if (!metric) {
    return (
      <section className="rounded-xl border border-amber-500/40 bg-[#0c1220] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">
              {selectedImporter} · HS {selectedCommodity} ({selectedYearFilter})
            </h2>
            <p className="mt-1 text-xs text-amber-200">
              No data — {missingStatus?.reason || "Reporter did not report bilateral data for this selection."}
            </p>
          </div>
          {actualLatestYear && actualLatestYear !== selectedYearFilter && (
            <button
              type="button"
              onClick={() => onSwitchYear(actualLatestYear)}
              className="cursor-pointer rounded-md border border-cyan-500/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
            >
              View actual latest year ({actualLatestYear})
            </button>
          )}
        </div>
      </section>
    );
  }

  const hhiAssessment = getHhiAssessment(metric.hhi_score, metric.hhi_status);
  const isConfidential = metric.status === "confidential_partners";

  return (
    <section
      aria-label="Country risk metrics"
      className="space-y-3 rounded-xl border border-slate-800 bg-[#0c1220] p-3.5"
    >
      {/* Country Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-white">
              {metric.name} ({metric.iso3})
            </h2>
            <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
              Trade Year: {metric.trade_year}
              {!metric.is_actual_latest_year
                ? ` (latest: ${metric.actual_latest_year})`
                : ""}
            </span>
            <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              GDP Year: {metric.gdp_year ?? "Missing"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            {metric.sector} · {metric.commodity_name} (HS {metric.commodity_code})
          </p>
        </div>

        <span
          className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${hhiAssessment.badgeClass}`}
        >
          {hhiAssessment.label}
        </span>
      </div>

      {/* Confidential Partners Callout (e.g. Germany LNG) */}
      {isConfidential && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <div>
            <span className="font-semibold">Suppliers confidential:</span>{" "}
            {metric.reason ||
              "Imports are reported under World / confidential partner aggregates. No bilateral arcs are invented."}
          </div>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {/* 1. World Total & Partner Coverage */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
          <div className="text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
            World Imports ({metric.trade_year})
          </div>
          <div className="mt-1 font-mono text-base font-bold text-white">
            {formatUsd(metric.total_imports_usd)}
          </div>
          <div className="mt-1 space-y-0.5 text-[11px] text-slate-300">
            <div>Named coverage: {formatPct(metric.coverage_pct)}</div>
            <div className="text-amber-200/90">
              Undisclosed / unspecified: {formatUsd(metric.undisclosed_usd)} (
              {formatPct(metric.undisclosed_share_pct)})
            </div>
          </div>
        </div>

        {/* 2. HHI Index (unavailable below 95%) */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
          <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
            <TrendingUp className="h-3 w-3 text-cyan-400" />
            HHI Concentration (0–10000)
          </div>
          {metric.hhi_score != null ? (
            <>
              <div className="mt-1 font-mono text-base font-bold text-white">
                {metric.hhi_score.toFixed(2)}
              </div>
              <p className="mt-1 text-[11px] text-slate-300">
                Over {metric.partner_count} named partners ({formatPct(metric.coverage_pct)} coverage).
              </p>
            </>
          ) : (
            <>
              <div className="mt-1 font-mono text-sm font-bold text-amber-300">
                HHI unavailable
              </div>
              <p className="mt-1 text-[11px] text-slate-300">
                {metric.hhi_reason || "Named partner coverage below 95% reliability threshold."}
              </p>
            </>
          )}
        </div>

        {/* 3. Import / GDP */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
          <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
            <AlertTriangle className="h-3 w-3 text-amber-400" />
            Import / GDP ({metric.gdp_year ?? "No GDP"})
          </div>
          <div className="mt-1 font-mono text-base font-bold text-white">
            {metric.import_to_gdp_pct != null
              ? `${metric.import_to_gdp_pct.toFixed(4)}%`
              : "No data"}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {metric.gdp_note || "Computed using World total / same-year World Bank GDP."}
          </p>
        </div>

        {/* 4. Composite Risk Score + Explicit Formula/Weights/Inputs */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
          <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
            <ShieldAlert className="h-3 w-3 text-rose-400" />
            Composite Risk (0–100)
          </div>
          {metric.composite_risk.score != null ? (
            <div className="mt-1 font-mono text-base font-bold text-white">
              {metric.composite_risk.score.toFixed(2)}
            </div>
          ) : (
            <div className="mt-1 font-mono text-sm font-bold text-amber-300">
              Unavailable
            </div>
          )}
          <p className="mt-1 text-[10px] text-slate-300">
            {metric.composite_risk.reason ||
              `Weights: HHI ${((metric.composite_risk.weights.hhi_norm ?? 0.5) * 100).toFixed(0)}%, GDP ${((metric.composite_risk.weights.import_gdp_norm ?? 0.25) * 100).toFixed(0)}%, Chokepoint ${((metric.composite_risk.weights.chokepoint_exposure ?? 0.25) * 100).toFixed(0)}%`}
          </p>
        </div>
      </div>

      {/* Composite Risk Formula & Inputs Transparency */}
      <div className="rounded-lg border border-slate-800/90 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-300">
        <div className="flex items-center gap-1.5 font-semibold text-slate-200">
          <Info className="h-3.5 w-3.5 text-cyan-400" />
          Composite Formula &amp; Inputs
        </div>
        <div className="mt-1 font-mono text-[10px] text-cyan-200/90">
          {metric.composite_risk.formula}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-slate-400">
          <span>HHI: {metric.composite_risk.inputs.hhi_score ?? "unavailable"}</span>
          <span>Import/GDP: {metric.composite_risk.inputs.import_to_gdp_pct ?? "unavailable"}%</span>
          <span>
            Confirmed Chokepoint Share:{" "}
            {metric.composite_risk.inputs.chokepoint_exposed_share != null
              ? `${(metric.composite_risk.inputs.chokepoint_exposed_share * 100).toFixed(2)}%`
              : "unavailable"}
          </span>
        </div>
        {metric.composite_risk.route_coverage_warning && (
          <p className="mt-1 text-[11px] text-amber-300">
            Warning: {metric.composite_risk.route_coverage_warning}
          </p>
        )}
      </div>
    </section>
  );
}
