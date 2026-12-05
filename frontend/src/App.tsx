import { Suspense, lazy, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import HeaderBar from "./components/HeaderBar";
import ImporterSidebar from "./components/ImporterSidebar";
import MetricsPanel from "./components/MetricsPanel";
import ExporterTable from "./components/ExporterTable";
import ChokepointPanel from "./components/ChokepointPanel";
import MethodologyDrawer from "./components/MethodologyDrawer";
import { useDashboardData } from "./hooks/useDashboardData";
import { useUrlFilters } from "./hooks/useUrlFilters";

const TradeMap = lazy(() => import("./components/TradeMap"));

export default function App() {
  const { filters, updateFilters } = useUrlFilters();
  const {
    meta,
    commodities,
    reporters,
    chokepoints,
    selectedChokepointDetail,
    metrics,
    ingestionStatuses,
    flows,
    bootLoading,
    dataLoading,
    bootError,
    dataError,
    retry,
  } = useDashboardData(filters);

  const [methodologyOpen, setMethodologyOpen] = useState(false);

  const activeMetric = useMemo(() => {
    return metrics.find((m) => m.iso3 === filters.importer) || null;
  }, [metrics, filters.importer]);

  const reporterIsoSet = useMemo(
    () => new Set(reporters.map((r) => r.iso3)),
    [reporters]
  );

  const selectedChokepointName = useMemo(() => {
    if (!filters.chokepoint) return null;
    return chokepoints.find((c) => c.portid === filters.chokepoint)?.portname || null;
  }, [chokepoints, filters.chokepoint]);

  const missingStatus = useMemo(() => {
    if (activeMetric) return undefined;
    return ingestionStatuses.find(
      (s) =>
        s.iso3 === filters.importer &&
        (filters.year === "latest" || String(s.year) === filters.year)
    );
  }, [activeMetric, ingestionStatuses, filters.importer, filters.year]);

  const actualLatestYear =
    meta?.actual_latest_years?.[`${filters.importer}:${filters.commodity}`];

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#090d16] text-slate-100 lg:h-screen lg:overflow-hidden">
      <HeaderBar
        meta={meta}
        commodities={commodities}
        reporters={reporters}
        filters={filters}
        activeTradeYear={activeMetric?.trade_year ?? null}
        activeGdpYear={activeMetric?.gdp_year ?? null}
        onUpdateFilters={updateFilters}
        onOpenMethodology={() => setMethodologyOpen(true)}
      />

      {bootError && (
        <div className="border-b border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs text-rose-200">
          Failed to initialize dashboard metadata: {bootError}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left: Ranked Importers */}
        <ImporterSidebar
          reporters={reporters}
          metrics={metrics}
          ingestionStatuses={ingestionStatuses}
          selectedImporter={filters.importer}
          selectedYearFilter={filters.year}
          loading={bootLoading || dataLoading}
          error={dataError || bootError}
          onSelectImporter={(iso3) => updateFilters({ importer: iso3 })}
          onRetry={retry}
        />

        {/* Center: Lazy-loaded Map + Metrics + Ranked Exporter Table */}
        <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
          <div className="h-[360px] shrink-0 overflow-hidden rounded-xl border border-slate-800 sm:h-[400px] lg:h-[52%] lg:min-h-[340px]">
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center bg-[#0c1220] text-xs text-slate-300">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-cyan-400" />
                  Loading interactive map engine...
                </div>
              }
            >
              <TradeMap
                metric={activeMetric}
                flows={flows}
                chokepoints={chokepoints}
                reporterIsoSet={reporterIsoSet}
                selectedPortId={filters.chokepoint}
                onSelectImporter={(iso3) => updateFilters({ importer: iso3 })}
                onSelectChokepoint={(portid) =>
                  updateFilters({
                    chokepoint: filters.chokepoint === portid ? "" : portid,
                  })
                }
              />
            </Suspense>
          </div>

          <MetricsPanel
            metric={activeMetric}
            selectedImporter={filters.importer}
            selectedCommodity={filters.commodity}
            selectedYearFilter={filters.year}
            actualLatestYear={actualLatestYear}
            missingStatus={missingStatus}
            loading={dataLoading}
            onSwitchYear={(yr) => updateFilters({ year: yr })}
          />

          <ExporterTable
            metric={activeMetric}
            flows={flows}
            selectedChokepointName={selectedChokepointName}
            loading={dataLoading}
          />
        </main>

        {/* Right: Route Coverage + Chokepoints */}
        <ChokepointPanel
          metric={activeMetric}
          chokepoints={chokepoints}
          selectedPortId={filters.chokepoint}
          selectedChokepointDetail={selectedChokepointDetail}
          onSelectChokepoint={(portid) => updateFilters({ chokepoint: portid })}
        />
      </div>

      <MethodologyDrawer
        open={methodologyOpen}
        meta={meta}
        activeMetric={activeMetric}
        onClose={() => setMethodologyOpen(false)}
      />
    </div>
  );
}
