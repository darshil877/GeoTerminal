import { useCallback, useEffect, useState } from "react";
import {
  fetchChokepointDetail,
  fetchChokepoints,
  fetchCommodities,
  fetchFlows,
  fetchMeta,
  fetchMetrics,
  fetchReporters,
} from "../api/client";
import type {
  Chokepoint,
  CommoditySummary,
  CountryMetric,
  CountryRow,
  IngestionStatus,
  MetaResponse,
  TradeFlow,
} from "../types/api";
import type { DashboardFilters } from "./useUrlFilters";

export const FLOWS_FETCH_LIMIT = 100;

export function useDashboardData(filters: DashboardFilters) {
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [commodities, setCommodities] = useState<CommoditySummary[]>([]);
  const [reporters, setReporters] = useState<CountryRow[]>([]);
  const [chokepoints, setChokepoints] = useState<Chokepoint[]>([]);
  const [selectedChokepointDetail, setSelectedChokepointDetail] = useState<Chokepoint | null>(null);

  const [metrics, setMetrics] = useState<CountryMetric[]>([]);
  const [ingestionStatuses, setIngestionStatuses] = useState<IngestionStatus[]>([]);
  const [flows, setFlows] = useState<TradeFlow[]>([]);

  const [bootLoading, setBootLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(true);
  const [bootError, setBootError] = useState("");
  const [dataError, setDataError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  // 1. Initial reference load: meta, commodities, reporters, chokepoints
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchMeta(controller.signal),
      fetchCommodities(controller.signal),
      fetchReporters(controller.signal),
      fetchChokepoints(controller.signal),
    ])
      .then(([m, cmds, reps, cps]) => {
        setMeta(m);
        setCommodities(cmds);
        setReporters(reps);
        setChokepoints(cps);
        setBootError("");
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setBootError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setBootLoading(false);
      });

    return () => controller.abort();
  }, [reloadNonce]);

  // 2. Metrics + Flows on filter changes (cancelling stale requests via AbortController)
  useEffect(() => {
    if (!filters.commodity) return;
    const controller = new AbortController();

    async function loadFiltered() {
      setDataLoading(true);
      setDataError("");
      try {
        const metricsRes = await fetchMetrics(filters.commodity, filters.year, controller.signal);
        if (controller.signal.aborted) return;

        setMetrics(metricsRes.metrics);
        setIngestionStatuses(metricsRes.ingestion_statuses);

        const activeMetric =
          metricsRes.metrics.find((m) => m.iso3 === filters.importer) || null;

        if (!activeMetric) {
          setFlows([]);
          return;
        }

        const flowsRes = await fetchFlows(
          filters.commodity,
          activeMetric.iso3,
          activeMetric.trade_year,
          FLOWS_FETCH_LIMIT,
          controller.signal
        );
        if (controller.signal.aborted) return;
        setFlows(flowsRes.flows);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setDataError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!controller.signal.aborted) setDataLoading(false);
      }
    }

    loadFiltered();
    return () => controller.abort();
  }, [filters.commodity, filters.importer, filters.year, reloadNonce]);

  // 3. Optional selected chokepoint 30-day history
  useEffect(() => {
    if (!filters.chokepoint) {
      return;
    }
    const controller = new AbortController();
    fetchChokepointDetail(filters.chokepoint, 30, controller.signal)
      .then((cp) => {
        if (!controller.signal.aborted) setSelectedChokepointDetail(cp);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setSelectedChokepointDetail(null);
      });
    return () => controller.abort();
  }, [filters.chokepoint]);

  const retry = useCallback(() => {
    setBootLoading(true);
    setDataLoading(true);
    setBootError("");
    setDataError("");
    setReloadNonce((n) => n + 1);
  }, []);

  const activeChokepointDetail =
    filters.chokepoint && selectedChokepointDetail?.portid === filters.chokepoint
      ? selectedChokepointDetail
      : null;

  return {
    meta,
    commodities,
    reporters,
    chokepoints,
    selectedChokepointDetail: activeChokepointDetail,
    metrics,
    ingestionStatuses,
    flows,
    bootLoading,
    dataLoading,
    bootError,
    dataError,
    retry,
  };
}
