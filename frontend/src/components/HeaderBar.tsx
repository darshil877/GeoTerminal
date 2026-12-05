import Glossary from "../Glossary";
import { BookOpen, Calendar, Clock, Globe2, AlertTriangle } from "lucide-react";
import type { DashboardFilters } from "../hooks/useUrlFilters";
import type { CommoditySummary, CountryRow, MetaResponse } from "../types/api";

interface HeaderBarProps {
  meta: MetaResponse | null;
  commodities: CommoditySummary[];
  reporters: CountryRow[];
  filters: DashboardFilters;
  activeTradeYear: number | null;
  activeGdpYear: number | null;
  onUpdateFilters: (patch: Partial<DashboardFilters>) => void;
  onOpenMethodology: () => void;
}

export default function HeaderBar({
  meta,
  commodities,
  reporters,
  filters,
  activeTradeYear,
  activeGdpYear,
  onUpdateFilters,
  onOpenMethodology,
}: HeaderBarProps) {
  const pwLatest = meta?.sources?.portwatch?.latest_observation_date || "—";
  const pwBaseStart = meta?.sources?.portwatch?.baseline_period?.start || "2023-01-01";
  const pwBaseEnd = meta?.sources?.portwatch?.baseline_period?.end || "2023-11-30";
  const lastUpdated = meta?.updated_at ? meta.updated_at.slice(0, 10) : "—";
  const years = meta?.available_trade_years || [2024, 2023, 2022];

  return (
    <header className="shrink-0 border-b border-slate-800 bg-[#0b101d] px-3 py-2.5 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Brand + Temporal Metadata */}
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-400">
            <Globe2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-bold tracking-wider text-white uppercase">
                GeoTerminal
              </h1>
              <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                D1 LIVE API
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                <Calendar className="h-3 w-3 text-cyan-400" />
                Trade: {activeTradeYear ?? (filters.year === "latest" ? "Latest" : filters.year)}
                {activeGdpYear ? ` · GDP: ${activeGdpYear}` : ""}
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                <Clock className="h-3 w-3 text-amber-400" />
                PortWatch: {pwLatest} (Base {pwBaseStart}..{pwBaseEnd})
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                Updated: {lastUpdated}
              </span>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-amber-200/90">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                Annual UN Comtrade trade values ({activeTradeYear ?? "historical"}) do not reflect current IMF PortWatch shipping flows ({pwLatest}).
              </span>
            </p>
          </div>
        </div>

        {/* Filters + Methodology Button */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex flex-col text-[10px] font-medium text-slate-400 uppercase">
            <span>Importer</span>
            <select
              aria-label="Select importer country"
              value={filters.importer}
              onChange={(e) => onUpdateFilters({ importer: e.target.value })}
              className="mt-0.5 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-medium text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              {reporters.map((r) => (
                <option key={r.iso3} value={r.iso3}>
                  {r.name} ({r.iso3})
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col text-[10px] font-medium text-slate-400 uppercase">
            <span>Commodity (HS6)</span>
            <select
              aria-label="Select HS commodity"
              value={filters.commodity}
              onChange={(e) => onUpdateFilters({ commodity: e.target.value })}
              className="mt-0.5 max-w-[230px] rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-medium text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              {commodities.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col text-[10px] font-medium text-slate-400 uppercase">
            <span>Trade Year</span>
            <select
              aria-label="Select trade year"
              value={filters.year}
              onChange={(e) => onUpdateFilters({ year: e.target.value })}
              className="mt-0.5 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs font-medium text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              <option value="latest">Latest available</option>
              {years.map((yr) => (
                <option key={yr} value={String(yr)}>
                  {yr}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={onOpenMethodology}
            className="mt-3.5 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 focus:ring-2 focus:ring-cyan-400 focus:outline-none"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Methodology &amp; Sources</span>
          </button>
          <div className="mt-3.5">
            <Glossary />
          </div>
        </div>
      </div>
    </header>
  );
}