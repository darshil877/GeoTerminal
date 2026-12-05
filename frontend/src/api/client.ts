import { z } from "zod";
import {
  ChokepointsResponseSchema,
  CommoditiesResponseSchema,
  CountriesResponseSchema,
  FlowsResponseSchema,
  MetaResponseSchema,
  MetricsResponseSchema,
  type Chokepoint,
  type CommoditySummary,
  type CountryRow,
  type FlowsResponseSchema as _unusedFlows,
  type MetaResponse,
} from "../types/api";

async function fetchJsonWithSchema<T extends z.ZodTypeAny>(
  path: string,
  schema: T,
  signal?: AbortSignal
): Promise<z.infer<T>> {
  const res = await fetch(path, { signal });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`Invalid JSON from ${path} (HTTP ${res.status})`);
  }

  if (!res.ok) {
    const apiErr = (json as { error?: { message?: string; code?: string } } | null)?.error;
    const msg = apiErr?.message
      ? `${apiErr.code || "API_ERROR"}: ${apiErr.message}`
      : `HTTP ${res.status} fetching ${path}`;
    throw new Error(msg);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const details = parsed.error.issues
      .slice(0, 4)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join(" | ");
    throw new Error(`API schema validation failed for ${path} — ${details}`);
  }
  return parsed.data;
}

export async function fetchMeta(signal?: AbortSignal): Promise<MetaResponse> {
  return fetchJsonWithSchema("/api/meta", MetaResponseSchema, signal);
}

export async function fetchCommodities(signal?: AbortSignal): Promise<CommoditySummary[]> {
  const res = await fetchJsonWithSchema("/api/commodities", CommoditiesResponseSchema, signal);
  return res.commodities;
}

export async function fetchReporters(signal?: AbortSignal): Promise<CountryRow[]> {
  const res = await fetchJsonWithSchema(
    "/api/countries?reporters_only=true",
    CountriesResponseSchema,
    signal
  );
  return res.countries;
}

export async function fetchChokepoints(signal?: AbortSignal): Promise<Chokepoint[]> {
  const res = await fetchJsonWithSchema("/api/chokepoints", ChokepointsResponseSchema, signal);
  return res.chokepoints;
}

export async function fetchChokepointDetail(
  portid: string,
  days = 30,
  signal?: AbortSignal
): Promise<Chokepoint | null> {
  const params = new URLSearchParams({ portid, days: String(days) });
  const res = await fetchJsonWithSchema(
    `/api/chokepoints?${params.toString()}`,
    ChokepointsResponseSchema,
    signal
  );
  return res.chokepoints[0] || null;
}

export async function fetchMetrics(
  commodity: string,
  year: string,
  signal?: AbortSignal
): Promise<z.infer<typeof MetricsResponseSchema>> {
  const params = new URLSearchParams({ commodity });
  if (year && year !== "latest") {
    params.set("year", year);
  }
  return fetchJsonWithSchema(`/api/metrics?${params.toString()}`, MetricsResponseSchema, signal);
}

export async function fetchFlows(
  commodity: string,
  importer: string,
  tradeYear: number | string,
  limit = 100,
  signal?: AbortSignal
): Promise<z.infer<typeof _unusedFlows>> {
  const params = new URLSearchParams({
    commodity,
    importer,
    year: String(tradeYear),
    limit: String(limit),
  });
  return fetchJsonWithSchema(`/api/flows?${params.toString()}`, FlowsResponseSchema, signal);
}
