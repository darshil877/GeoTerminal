-- GeoTerminal D1 Initial Schema (Phase 3)

CREATE TABLE IF NOT EXISTS countries (
  iso3 TEXT PRIMARY KEY,
  comtrade_code TEXT,
  name TEXT NOT NULL,
  lat REAL,
  lon REAL,
  is_reporter INTEGER NOT NULL DEFAULT 0,
  coord_source TEXT,
  row_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS commodities (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sector TEXT NOT NULL,
  row_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS country_gdp (
  iso3 TEXT NOT NULL,
  year INTEGER NOT NULL,
  gdp_usd REAL,
  source TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  row_hash TEXT NOT NULL,
  PRIMARY KEY (iso3, year)
);

CREATE TABLE IF NOT EXISTS country_metrics (
  importer_iso3 TEXT NOT NULL,
  commodity_code TEXT NOT NULL,
  trade_year INTEGER NOT NULL,
  gdp_year INTEGER,
  status TEXT NOT NULL,
  reason TEXT,
  total_imports_usd REAL NOT NULL,
  total_source TEXT NOT NULL,
  world_reported_usd REAL,
  named_partner_total_usd REAL NOT NULL,
  coverage_pct REAL NOT NULL,
  undisclosed_usd REAL NOT NULL,
  undisclosed_share_pct REAL NOT NULL,
  partner_count INTEGER NOT NULL,
  hhi_score REAL,
  hhi_status TEXT NOT NULL,
  hhi_reason TEXT,
  import_to_gdp_pct REAL,
  gdp_note TEXT,
  chokepoint_exposed_share_pct REAL,
  mapped_route_pct REAL NOT NULL,
  alternative_route_pct REAL NOT NULL,
  unknown_route_pct REAL NOT NULL,
  unknown_route_usd REAL NOT NULL,
  composite_risk_score REAL,
  composite_risk_status TEXT NOT NULL,
  composite_risk_reason TEXT,
  composite_risk_formula TEXT NOT NULL,
  composite_risk_weights_json TEXT NOT NULL,
  composite_risk_inputs_json TEXT NOT NULL,
  route_coverage_warning TEXT,
  is_actual_latest_year INTEGER NOT NULL,
  actual_latest_year INTEGER NOT NULL,
  chokepoint_latest_date TEXT,
  temporal_discrepancy_note TEXT NOT NULL,
  row_hash TEXT NOT NULL,
  PRIMARY KEY (importer_iso3, commodity_code, trade_year)
);

CREATE INDEX IF NOT EXISTS idx_country_metrics_cmd_year
  ON country_metrics (commodity_code, trade_year, hhi_score DESC);

CREATE TABLE IF NOT EXISTS trade_flows (
  importer_iso3 TEXT NOT NULL,
  exporter_iso3 TEXT NOT NULL,
  commodity_code TEXT NOT NULL,
  trade_year INTEGER NOT NULL,
  exporter_code INTEGER,
  value_usd REAL NOT NULL,
  share_pct REAL NOT NULL,
  route_status TEXT NOT NULL,
  route_label TEXT NOT NULL,
  transport_mode TEXT NOT NULL,
  chokepoints_json TEXT NOT NULL,
  alternative_routes_json TEXT NOT NULL,
  assumption_note TEXT NOT NULL,
  row_hash TEXT NOT NULL,
  PRIMARY KEY (importer_iso3, exporter_iso3, commodity_code, trade_year)
);

CREATE INDEX IF NOT EXISTS idx_trade_flows_imp_cmd_yr
  ON trade_flows (importer_iso3, commodity_code, trade_year, value_usd DESC);

CREATE INDEX IF NOT EXISTS idx_trade_flows_exporter
  ON trade_flows (exporter_iso3);

CREATE TABLE IF NOT EXISTS chokepoints (
  portid TEXT PRIMARY KEY,
  portname TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  annual_vessel_count_total INTEGER,
  industry_top1 TEXT,
  industry_top2 TEXT,
  industry_top3 TEXT,
  disruption_status TEXT NOT NULL,
  disruption_reason TEXT,
  latest_7d_start TEXT,
  latest_7d_end TEXT,
  latest_7d_avg_transits REAL,
  latest_7d_avg_capacity REAL,
  baseline_start TEXT NOT NULL,
  baseline_end TEXT NOT NULL,
  baseline_avg_transits REAL,
  baseline_avg_capacity REAL,
  pct_change REAL,
  row_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chokepoint_daily (
  portid TEXT NOT NULL,
  obs_date TEXT NOT NULL,
  n_total INTEGER,
  n_tanker INTEGER,
  n_container INTEGER,
  n_dry_bulk INTEGER,
  n_cargo INTEGER,
  capacity REAL,
  row_hash TEXT NOT NULL,
  PRIMARY KEY (portid, obs_date)
);

CREATE INDEX IF NOT EXISTS idx_chokepoint_daily_date
  ON chokepoint_daily (obs_date);

CREATE TABLE IF NOT EXISTS route_mapping (
  origin_iso3 TEXT NOT NULL,
  destination_iso3 TEXT NOT NULL,
  commodity_code TEXT NOT NULL,
  route_type TEXT NOT NULL,
  chokepoints_json TEXT NOT NULL,
  alternative_routes_json TEXT NOT NULL,
  transport_mode TEXT NOT NULL,
  assumption_note TEXT NOT NULL,
  label TEXT NOT NULL,
  row_hash TEXT NOT NULL,
  PRIMARY KEY (origin_iso3, destination_iso3, commodity_code)
);

CREATE INDEX IF NOT EXISTS idx_route_mapping_dest
  ON route_mapping (destination_iso3);

CREATE TABLE IF NOT EXISTS ingestion_runs (
  iso3 TEXT NOT NULL,
  commodity_code TEXT NOT NULL,
  year INTEGER NOT NULL,
  reporter_code TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT,
  retrieved_at TEXT NOT NULL,
  row_hash TEXT NOT NULL,
  PRIMARY KEY (iso3, commodity_code, year)
);

CREATE INDEX IF NOT EXISTS idx_ingestion_runs_status
  ON ingestion_runs (status);

CREATE TABLE IF NOT EXISTS dataset_meta (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  row_hash TEXT NOT NULL
);
