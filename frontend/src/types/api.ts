import { z } from "zod";

export const CompositeRiskSchema = z.object({
  score: z.number().nullable(),
  status: z.string(),
  reason: z.string().nullable(),
  formula: z.string(),
  weights: z.record(z.string(), z.number()),
  inputs: z.record(z.string(), z.number().nullable()),
  route_coverage_warning: z.string().nullable().optional(),
});

export const CountryMetricSchema = z.object({
  iso3: z.string(),
  name: z.string(),
  lat: z.number().nullable(),
  lon: z.number().nullable(),
  commodity_code: z.string(),
  commodity_name: z.string(),
  sector: z.string(),
  trade_year: z.number(),
  gdp_year: z.number().nullable(),
  is_actual_latest_year: z.boolean(),
  actual_latest_year: z.number(),
  status: z.string(),
  reason: z.string().nullable(),
  total_imports_usd: z.number(),
  total_source: z.string(),
  world_reported_usd: z.number().nullable(),
  named_partner_total_usd: z.number(),
  coverage_pct: z.number(),
  undisclosed_usd: z.number(),
  undisclosed_share_pct: z.number(),
  partner_count: z.number(),
  hhi_score: z.number().nullable(),
  hhi_status: z.string(),
  hhi_reason: z.string().nullable(),
  import_to_gdp_pct: z.number().nullable(),
  gdp_note: z.string().nullable(),
  chokepoint_exposed_share_pct: z.number().nullable(),
  mapped_route_pct: z.number(),
  alternative_route_pct: z.number(),
  unknown_route_pct: z.number(),
  unknown_route_usd: z.number(),
  composite_risk: CompositeRiskSchema,
  chokepoint_latest_date: z.string().nullable(),
  temporal_discrepancy_note: z.string(),
});

export const IngestionStatusSchema = z.object({
  iso3: z.string(),
  commodity_code: z.string(),
  year: z.number(),
  status: z.string(),
  reason: z.string().nullable(),
  retrieved_at: z.string(),
});

export const MetricsResponseSchema = z.object({
  count: z.number(),
  metrics: z.array(CountryMetricSchema),
  ingestion_statuses: z.array(IngestionStatusSchema),
});

export const TradeFlowSchema = z.object({
  importer_iso3: z.string(),
  importer_name: z.string(),
  importer_lat: z.number().nullable(),
  importer_lon: z.number().nullable(),
  exporter_iso3: z.string(),
  exporter_name: z.string(),
  exporter_lat: z.number().nullable(),
  exporter_lon: z.number().nullable(),
  exporter_coord_source: z.string().nullable(),
  commodity_code: z.string(),
  commodity_name: z.string(),
  trade_year: z.number(),
  value_usd: z.number(),
  share_pct: z.number(),
  route_status: z.string(),
  route_label: z.string(),
  transport_mode: z.string(),
  chokepoints: z.array(z.string()),
  alternative_routes: z.array(z.array(z.string())),
  assumption_note: z.string(),
  importer_hhi: z.number().nullable(),
  importer_hhi_status: z.string(),
  coverage_pct: z.number(),
  undisclosed_usd: z.number(),
  undisclosed_share_pct: z.number(),
});

export const FlowsResponseSchema = z.object({
  count: z.number(),
  flows: z.array(TradeFlowSchema),
});

export const CommoditySummarySchema = z.object({
  code: z.string(),
  name: z.string(),
  sector: z.string(),
  reporter_count: z.number(),
  latest_trade_year: z.number().nullable(),
});

export const CommoditiesResponseSchema = z.object({
  count: z.number(),
  commodities: z.array(CommoditySummarySchema),
});

export const CountryRowSchema = z.object({
  iso3: z.string(),
  comtrade_code: z.string().nullable(),
  name: z.string(),
  lat: z.number().nullable(),
  lon: z.number().nullable(),
  is_reporter: z.boolean(),
  coord_source: z.string().nullable(),
});

export const CountriesResponseSchema = z.object({
  count: z.number(),
  countries: z.array(CountryRowSchema),
});

export const ChokepointDisruptionSchema = z.object({
  status: z.string(),
  reason: z.string().nullable(),
  latest_7d_start: z.string().nullable(),
  latest_7d_end: z.string().nullable(),
  latest_7d_avg_transits: z.number().nullable(),
  latest_7d_avg_capacity: z.number().nullable(),
  baseline_start: z.string(),
  baseline_end: z.string(),
  baseline_avg_transits: z.number().nullable(),
  baseline_avg_capacity: z.number().nullable(),
  pct_change: z.number().nullable(),
});

export const ChokepointDailyPointSchema = z.object({
  date: z.string(),
  n_total: z.number().nullable(),
  n_tanker: z.number().nullable(),
  n_container: z.number().nullable(),
  n_dry_bulk: z.number().nullable(),
  n_cargo: z.number().nullable(),
  capacity: z.number().nullable(),
});

export const ChokepointSchema = z.object({
  portid: z.string(),
  portname: z.string(),
  lat: z.number(),
  lon: z.number(),
  annual_vessel_count_total: z.number().nullable(),
  industry_top1: z.string().nullable(),
  industry_top2: z.string().nullable(),
  industry_top3: z.string().nullable(),
  disruption: ChokepointDisruptionSchema,
  daily: z.array(ChokepointDailyPointSchema).optional(),
});

export const ChokepointsResponseSchema = z.object({
  count: z.number(),
  chokepoints: z.array(ChokepointSchema),
});

export const MetaResponseSchema = z.object({
  project: z.string(),
  temporal_discrepancy_note: z.string(),
  sources: z.object({
    comtrade: z.object({
      endpoint: z.string(),
      partner_areas_retrieved_at: z.string(),
      calls_used_this_run: z.number().optional(),
      calls_used_today: z.number().optional(),
      daily_limit: z.number().optional(),
    }),
    worldbank: z.object({
      indicator: z.string(),
      gdp_retrieved_at: z.string(),
      coords_retrieved_at: z.string(),
    }),
    portwatch: z.object({
      source: z.string(),
      metadata_retrieved_at: z.string(),
      daily_retrieved_at: z.string(),
      latest_observation_date: z.string().nullable(),
      baseline_period: z.object({
        start: z.string(),
        end: z.string(),
      }),
    }),
  }),
  actual_latest_years: z.record(z.string(), z.string()),
  route_methodology_note: z.string(),
  route_label: z.string(),
  updated_at: z.string().nullable(),
  available_trade_years: z.array(z.number()),
  ingestion_summary: z.record(z.string(), z.number()),
});

export type CountryMetric = z.infer<typeof CountryMetricSchema>;
export type IngestionStatus = z.infer<typeof IngestionStatusSchema>;
export type TradeFlow = z.infer<typeof TradeFlowSchema>;
export type CommoditySummary = z.infer<typeof CommoditySummarySchema>;
export type CountryRow = z.infer<typeof CountryRowSchema>;
export type Chokepoint = z.infer<typeof ChokepointSchema>;
export type MetaResponse = z.infer<typeof MetaResponseSchema>;
