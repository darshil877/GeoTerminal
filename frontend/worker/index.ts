import { z } from "zod";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

const CACHE_OK = "public, max-age=300";
const CACHE_ERR = "no-store";

const Iso3Schema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{3}$/, "Expected 3-character ISO3 code (e.g. IND, JPN, S19)");

const CommoditySchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Expected 6-digit HS commodity code (e.g. 270900)");

const YearSchema = z.coerce
  .number()
  .int()
  .min(2000)
  .max(2030);

const BooleanFlagSchema = z.enum(["true", "false"]);

const CountriesQuerySchema = z.object({
  reporters_only: BooleanFlagSchema.optional().default("false"),
});

const FlowsQuerySchema = z.object({
  commodity: CommoditySchema.optional(),
  importer: Iso3Schema.optional(),
  year: YearSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

const MetricsQuerySchema = z.object({
  commodity: CommoditySchema.optional(),
  importer: Iso3Schema.optional(),
  year: YearSchema.optional(),
  include_all_years: BooleanFlagSchema.optional().default("false"),
});

const ChokepointsQuerySchema = z.object({
  portid: z
    .string()
    .trim()
    .regex(/^chokepoint\d{1,2}$/, "Expected portid like chokepoint1..chokepoint28")
    .optional(),
  days: z.coerce.number().int().min(1).max(400).optional().default(30),
  include_daily: BooleanFlagSchema.optional().default("false"),
});

function jsonOk(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": CACHE_OK,
    },
  });
}

function jsonError(
  status: number,
  code: string,
  message: string,
  issues?: Array<{ path: string; message: string }>
): Response {
  return new Response(
    JSON.stringify({
      error: {
        code,
        message,
        ...(issues ? { issues } : {}),
      },
    }),
    {
      status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": CACHE_ERR,
      },
    }
  );
}

function parseQuery<T extends z.ZodTypeAny>(
  searchParams: URLSearchParams,
  schema: T
): { ok: true; data: z.infer<T> } | { ok: false; response: Response } {
  const raw: Record<string, string> = {};
  for (const [k, v] of searchParams.entries()) {
    raw[k] = v;
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({
      path: i.path.join(".") || "(query)",
      message: i.message,
    }));
    return {
      ok: false,
      response: jsonError(400, "INVALID_QUERY", "Invalid query parameter(s)", issues),
    };
  }
  return { ok: true, data: result.data };
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function handleMeta(env: Env): Promise<Response> {
  const metaRow = await env.DB.prepare(
    "SELECT value_json, updated_at FROM dataset_meta WHERE key = ?"
  )
    .bind("global_metadata")
    .first<{ value_json: string; updated_at: string }>();

  const statusRows = await env.DB.prepare(
    "SELECT status, COUNT(*) AS cnt FROM ingestion_runs GROUP BY status"
  ).all<{ status: string; cnt: number }>();

  const yearsRows = await env.DB.prepare(
    "SELECT DISTINCT trade_year FROM country_metrics ORDER BY trade_year DESC"
  ).all<{ trade_year: number }>();

  const parsedMeta = metaRow ? safeJsonParse<Record<string, unknown>>(metaRow.value_json, {}) : {};
  const ingestionCounts: Record<string, number> = {};
  for (const row of statusRows.results || []) {
    ingestionCounts[row.status] = Number(row.cnt);
  }

  return jsonOk({
    ...parsedMeta,
    updated_at: metaRow?.updated_at || null,
    available_trade_years: (yearsRows.results || []).map((r) => r.trade_year),
    ingestion_summary: ingestionCounts,
  });
}

async function handleCountries(env: Env, url: URL): Promise<Response> {
  const parsed = parseQuery(url.searchParams, CountriesQuerySchema);
  if (!parsed.ok) return parsed.response;

  const whereClause = parsed.data.reporters_only === "true" ? "WHERE is_reporter = 1" : "";
  const { results } = await env.DB.prepare(
    `SELECT iso3, comtrade_code, name, lat, lon, is_reporter, coord_source
     FROM countries ${whereClause}
     ORDER BY is_reporter DESC, name ASC`
  ).all();

  return jsonOk({
    count: (results || []).length,
    countries: (results || []).map((r) => ({
      ...r,
      is_reporter: Boolean(r.is_reporter),
    })),
  });
}

async function handleCommodities(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT c.code, c.name, c.sector,
            COUNT(DISTINCT cm.importer_iso3) AS reporter_count,
            MAX(cm.trade_year) AS latest_trade_year
     FROM commodities c
     LEFT JOIN country_metrics cm ON cm.commodity_code = c.code
     GROUP BY c.code, c.name, c.sector
     ORDER BY c.sector ASC, c.code ASC`
  ).all();

  return jsonOk({
    count: (results || []).length,
    commodities: results || [],
  });
}

async function handleMetrics(env: Env, url: URL): Promise<Response> {
  const parsed = parseQuery(url.searchParams, MetricsQuerySchema);
  if (!parsed.ok) return parsed.response;

  const { commodity, importer, year, include_all_years } = parsed.data;
  const conditions: string[] = [];
  const binds: unknown[] = [];

  if (commodity) {
    conditions.push("cm.commodity_code = ?");
    binds.push(commodity);
  }
  if (importer) {
    conditions.push("cm.importer_iso3 = ?");
    binds.push(importer);
  }
  if (year !== undefined) {
    conditions.push("cm.trade_year = ?");
    binds.push(year);
  } else if (include_all_years !== "true") {
    conditions.push("cm.is_actual_latest_year = 1");
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const sql = `
    SELECT cm.*, c.name AS importer_name, c.lat AS importer_lat, c.lon AS importer_lon,
           cmd.name AS commodity_name, cmd.sector
    FROM country_metrics cm
    JOIN countries c ON c.iso3 = cm.importer_iso3
    JOIN commodities cmd ON cmd.code = cm.commodity_code
    ${whereSql}
    ORDER BY (cm.hhi_score IS NULL) ASC, cm.hhi_score DESC, cm.total_imports_usd DESC
  `;

  const { results } = await env.DB.prepare(sql).bind(...binds).all<Record<string, unknown>>();

  const metrics = (results || []).map((row) => ({
    iso3: row.importer_iso3,
    name: row.importer_name,
    lat: row.importer_lat,
    lon: row.importer_lon,
    commodity_code: row.commodity_code,
    commodity_name: row.commodity_name,
    sector: row.sector,
    trade_year: row.trade_year,
    gdp_year: row.gdp_year,
    is_actual_latest_year: Boolean(row.is_actual_latest_year),
    actual_latest_year: row.actual_latest_year,
    status: row.status,
    reason: row.reason,
    total_imports_usd: row.total_imports_usd,
    total_source: row.total_source,
    world_reported_usd: row.world_reported_usd,
    named_partner_total_usd: row.named_partner_total_usd,
    coverage_pct: row.coverage_pct,
    undisclosed_usd: row.undisclosed_usd,
    undisclosed_share_pct: row.undisclosed_share_pct,
    partner_count: row.partner_count,
    hhi_score: row.hhi_score,
    hhi_status: row.hhi_status,
    hhi_reason: row.hhi_reason,
    import_to_gdp_pct: row.import_to_gdp_pct,
    gdp_note: row.gdp_note,
    chokepoint_exposed_share_pct: row.chokepoint_exposed_share_pct,
    mapped_route_pct: row.mapped_route_pct,
    alternative_route_pct: row.alternative_route_pct,
    unknown_route_pct: row.unknown_route_pct,
    unknown_route_usd: row.unknown_route_usd,
    composite_risk: {
      score: row.composite_risk_score,
      status: row.composite_risk_status,
      reason: row.composite_risk_reason,
      formula: row.composite_risk_formula,
      weights: safeJsonParse(row.composite_risk_weights_json, {}),
      inputs: safeJsonParse(row.composite_risk_inputs_json, {}),
      route_coverage_warning: row.route_coverage_warning,
    },
    chokepoint_latest_date: row.chokepoint_latest_date,
    temporal_discrepancy_note: row.temporal_discrepancy_note,
  }));

  // Also include ingestion statuses for transparency when filtered
  const ingConds: string[] = [];
  const ingBinds: unknown[] = [];
  if (commodity) {
    ingConds.push("commodity_code = ?");
    ingBinds.push(commodity);
  }
  if (importer) {
    ingConds.push("iso3 = ?");
    ingBinds.push(importer);
  }
  if (year !== undefined) {
    ingConds.push("year = ?");
    ingBinds.push(year);
  }
  const ingWhere = ingConds.length > 0 ? `WHERE ${ingConds.join(" AND ")}` : "";
  const ingRes = await env.DB.prepare(
    `SELECT iso3, commodity_code, year, status, reason, retrieved_at
     FROM ingestion_runs ${ingWhere}
     ORDER BY iso3 ASC, commodity_code ASC, year DESC`
  )
    .bind(...ingBinds)
    .all();

  return jsonOk({
    count: metrics.length,
    metrics,
    ingestion_statuses: ingRes.results || [],
  });
}

async function handleFlows(env: Env, url: URL): Promise<Response> {
  const parsed = parseQuery(url.searchParams, FlowsQuerySchema);
  if (!parsed.ok) return parsed.response;

  const { commodity, importer, year, limit } = parsed.data;
  const conditions: string[] = [];
  const binds: unknown[] = [];

  if (commodity) {
    conditions.push("tf.commodity_code = ?");
    binds.push(commodity);
  }
  if (importer) {
    conditions.push("tf.importer_iso3 = ?");
    binds.push(importer);
  }
  if (year !== undefined) {
    conditions.push("tf.trade_year = ?");
    binds.push(year);
  } else {
    conditions.push("cm.is_actual_latest_year = 1");
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  binds.push(limit);

  const sql = `
    SELECT tf.importer_iso3, imp.name AS importer_name, imp.lat AS importer_lat, imp.lon AS importer_lon,
           tf.exporter_iso3, exp.name AS exporter_name, exp.lat AS exporter_lat, exp.lon AS exporter_lon,
           exp.coord_source AS exporter_coord_source,
           tf.commodity_code, cmd.name AS commodity_name, tf.trade_year,
           tf.value_usd, tf.share_pct, tf.route_status, tf.route_label, tf.transport_mode,
           tf.chokepoints_json, tf.alternative_routes_json, tf.assumption_note,
           cm.hhi_score AS importer_hhi, cm.hhi_status AS importer_hhi_status,
           cm.coverage_pct, cm.undisclosed_usd, cm.undisclosed_share_pct
    FROM trade_flows tf
    JOIN country_metrics cm
      ON cm.importer_iso3 = tf.importer_iso3
     AND cm.commodity_code = tf.commodity_code
     AND cm.trade_year = tf.trade_year
    JOIN countries imp ON imp.iso3 = tf.importer_iso3
    JOIN countries exp ON exp.iso3 = tf.exporter_iso3
    JOIN commodities cmd ON cmd.code = tf.commodity_code
    ${whereSql}
    ORDER BY tf.value_usd DESC
    LIMIT ?
  `;

  const { results } = await env.DB.prepare(sql).bind(...binds).all<Record<string, unknown>>();

  const flows = (results || []).map((row) => ({
    importer_iso3: row.importer_iso3,
    importer_name: row.importer_name,
    importer_lat: row.importer_lat,
    importer_lon: row.importer_lon,
    exporter_iso3: row.exporter_iso3,
    exporter_name: row.exporter_name,
    exporter_lat: row.exporter_lat,
    exporter_lon: row.exporter_lon,
    exporter_coord_source: row.exporter_coord_source,
    commodity_code: row.commodity_code,
    commodity_name: row.commodity_name,
    trade_year: row.trade_year,
    value_usd: row.value_usd,
    share_pct: row.share_pct,
    route_status: row.route_status,
    route_label: row.route_label,
    transport_mode: row.transport_mode,
    chokepoints: safeJsonParse<string[]>(row.chokepoints_json, []),
    alternative_routes: safeJsonParse<string[][]>(row.alternative_routes_json, []),
    assumption_note: row.assumption_note,
    importer_hhi: row.importer_hhi,
    importer_hhi_status: row.importer_hhi_status,
    coverage_pct: row.coverage_pct,
    undisclosed_usd: row.undisclosed_usd,
    undisclosed_share_pct: row.undisclosed_share_pct,
  }));

  return jsonOk({
    count: flows.length,
    flows,
  });
}

async function handleChokepoints(env: Env, url: URL): Promise<Response> {
  const parsed = parseQuery(url.searchParams, ChokepointsQuerySchema);
  if (!parsed.ok) return parsed.response;

  const { portid, days, include_daily } = parsed.data;
  const whereSql = portid ? "WHERE portid = ?" : "";
  const binds = portid ? [portid] : [];

  const { results } = await env.DB.prepare(
    `SELECT * FROM chokepoints ${whereSql} ORDER BY portid ASC`
  )
    .bind(...binds)
    .all<Record<string, unknown>>();

  if (portid && (!results || results.length === 0)) {
    return jsonError(404, "NOT_FOUND", `Chokepoint '${portid}' not found`);
  }

  let dailyByPort: Record<string, unknown[]> = {};
  if (portid || include_daily === "true") {
    const dailySql = portid
      ? `SELECT portid, obs_date, n_total, n_tanker, n_container, n_dry_bulk, n_cargo, capacity
         FROM chokepoint_daily WHERE portid = ? ORDER BY obs_date DESC LIMIT ?`
      : `SELECT portid, obs_date, n_total, n_tanker, n_container, n_dry_bulk, n_cargo, capacity
         FROM chokepoint_daily
         WHERE obs_date >= (SELECT date(MAX(obs_date), ?) FROM chokepoint_daily)
         ORDER BY portid ASC, obs_date ASC`;
    const dailyBinds = portid ? [portid, days] : [`-${days - 1} days`];
    const dailyRes = await env.DB.prepare(dailySql).bind(...dailyBinds).all<Record<string, unknown>>();

    for (const d of dailyRes.results || []) {
      const pid = String(d.portid);
      if (!dailyByPort[pid]) dailyByPort[pid] = [];
      dailyByPort[pid].push({
        date: d.obs_date,
        n_total: d.n_total,
        n_tanker: d.n_tanker,
        n_container: d.n_container,
        n_dry_bulk: d.n_dry_bulk,
        n_cargo: d.n_cargo,
        capacity: d.capacity,
      });
    }
    if (portid && dailyByPort[portid]) {
      dailyByPort[portid].reverse();
    }
  }

  const chokepoints = (results || []).map((cp) => ({
    portid: cp.portid,
    portname: cp.portname,
    lat: cp.lat,
    lon: cp.lon,
    annual_vessel_count_total: cp.annual_vessel_count_total,
    industry_top1: cp.industry_top1,
    industry_top2: cp.industry_top2,
    industry_top3: cp.industry_top3,
    disruption: {
      status: cp.disruption_status,
      reason: cp.disruption_reason,
      latest_7d_start: cp.latest_7d_start,
      latest_7d_end: cp.latest_7d_end,
      latest_7d_avg_transits: cp.latest_7d_avg_transits,
      latest_7d_avg_capacity: cp.latest_7d_avg_capacity,
      baseline_start: cp.baseline_start,
      baseline_end: cp.baseline_end,
      baseline_avg_transits: cp.baseline_avg_transits,
      baseline_avg_capacity: cp.baseline_avg_capacity,
      pct_change: cp.pct_change,
    },
    ...(portid || include_daily === "true"
      ? { daily: dailyByPort[String(cp.portid)] || [] }
      : {}),
  }));

  return jsonOk({
    count: chokepoints.length,
    chokepoints,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonError(405, "METHOD_NOT_ALLOWED", "API is read-only; only GET and HEAD are permitted");
      }

      try {
        switch (url.pathname) {
          case "/api/meta":
            return await handleMeta(env);
          case "/api/countries":
            return await handleCountries(env, url);
          case "/api/commodities":
            return await handleCommodities(env);
          case "/api/metrics":
            return await handleMetrics(env, url);
          case "/api/flows":
            return await handleFlows(env, url);
          case "/api/chokepoints":
            return await handleChokepoints(env, url);
          default:
            return jsonError(404, "NOT_FOUND", `Unknown API endpoint: ${url.pathname}`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return jsonError(500, "INTERNAL_ERROR", `Database query error: ${message}`);
      }
    }

    return env.ASSETS.fetch(request);
  },
};
