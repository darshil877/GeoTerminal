import argparse
import hashlib
import json
import logging
from pathlib import Path
from typing import Any

from config import OUTPUT_DIR, PROJECT_NAME, ROUTE_MAPPING_FILE

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(f"{PROJECT_NAME}.d1_export")

DEFAULT_DATASET_PATH = OUTPUT_DIR / "geoterminal_dataset.json"
DEFAULT_SQL_DIR = OUTPUT_DIR / "d1_sql"


def default_manifest_for_target(target: str) -> Path:
    return OUTPUT_DIR / f"d1_manifest_{target}.json"


def sql_literal(val: Any) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, (int, float)):
        return str(val)
    text = str(val).replace("'", "''")
    return f"'{text}'"


def compute_row_hash(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:24]


def build_upsert_sql(
    table: str,
    columns: list[str],
    pk_columns: list[str],
    row_dict: dict[str, Any],
) -> str:
    cols_sql = ", ".join(columns)
    vals_sql = ", ".join(sql_literal(row_dict[c]) for c in columns)
    pk_sql = ", ".join(pk_columns)
    non_pk = [c for c in columns if c not in pk_columns]
    updates_sql = ", ".join(f"{c} = excluded.{c}" for c in non_pk)
    return (
        f"INSERT INTO {table} ({cols_sql}) VALUES ({vals_sql}) "
        f"ON CONFLICT({pk_sql}) DO UPDATE SET {updates_sql} "
        f"WHERE excluded.row_hash IS NOT {table}.row_hash;"
    )


TABLE_SCHEMAS: dict[str, dict[str, Any]] = {
    "countries": {
        "pk": ["iso3"],
        "columns": ["iso3", "comtrade_code", "name", "lat", "lon", "is_reporter", "coord_source", "row_hash"],
        "indexes": 0,
    },
    "commodities": {
        "pk": ["code"],
        "columns": ["code", "name", "sector", "row_hash"],
        "indexes": 0,
    },
    "country_gdp": {
        "pk": ["iso3", "year"],
        "columns": ["iso3", "year", "gdp_usd", "source", "retrieved_at", "row_hash"],
        "indexes": 0,
    },
    "country_metrics": {
        "pk": ["importer_iso3", "commodity_code", "trade_year"],
        "columns": [
            "importer_iso3", "commodity_code", "trade_year", "gdp_year", "status", "reason",
            "total_imports_usd", "total_source", "world_reported_usd", "named_partner_total_usd",
            "coverage_pct", "undisclosed_usd", "undisclosed_share_pct", "partner_count",
            "hhi_score", "hhi_status", "hhi_reason", "import_to_gdp_pct", "gdp_note",
            "chokepoint_exposed_share_pct", "mapped_route_pct", "alternative_route_pct",
            "unknown_route_pct", "unknown_route_usd", "composite_risk_score",
            "composite_risk_status", "composite_risk_reason", "composite_risk_formula",
            "composite_risk_weights_json", "composite_risk_inputs_json", "route_coverage_warning",
            "is_actual_latest_year", "actual_latest_year", "chokepoint_latest_date",
            "temporal_discrepancy_note", "row_hash",
        ],
        "indexes": 1,
    },
    "trade_flows": {
        "pk": ["importer_iso3", "exporter_iso3", "commodity_code", "trade_year"],
        "columns": [
            "importer_iso3", "exporter_iso3", "commodity_code", "trade_year", "exporter_code",
            "value_usd", "share_pct", "route_status", "route_label", "transport_mode",
            "chokepoints_json", "alternative_routes_json", "assumption_note", "row_hash",
        ],
        "indexes": 2,
    },
    "chokepoints": {
        "pk": ["portid"],
        "columns": [
            "portid", "portname", "lat", "lon", "annual_vessel_count_total",
            "industry_top1", "industry_top2", "industry_top3", "disruption_status",
            "disruption_reason", "latest_7d_start", "latest_7d_end",
            "latest_7d_avg_transits", "latest_7d_avg_capacity", "baseline_start",
            "baseline_end", "baseline_avg_transits", "baseline_avg_capacity",
            "pct_change", "row_hash",
        ],
        "indexes": 0,
    },
    "chokepoint_daily": {
        "pk": ["portid", "obs_date"],
        "columns": [
            "portid", "obs_date", "n_total", "n_tanker", "n_container",
            "n_dry_bulk", "n_cargo", "capacity", "row_hash",
        ],
        "indexes": 1,
    },
    "route_mapping": {
        "pk": ["origin_iso3", "destination_iso3", "commodity_code"],
        "columns": [
            "origin_iso3", "destination_iso3", "commodity_code", "route_type",
            "chokepoints_json", "alternative_routes_json", "transport_mode",
            "assumption_note", "label", "row_hash",
        ],
        "indexes": 1,
    },
    "ingestion_runs": {
        "pk": ["iso3", "commodity_code", "year"],
        "columns": [
            "iso3", "commodity_code", "year", "reporter_code", "status",
            "reason", "retrieved_at", "row_hash",
        ],
        "indexes": 1,
    },
    "dataset_meta": {
        "pk": ["key"],
        "columns": ["key", "value_json", "updated_at", "row_hash"],
        "indexes": 0,
    },
}


def extract_table_rows(dataset: dict[str, Any], route_mapping_raw: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    rows: dict[str, list[dict[str, Any]]] = {t: [] for t in TABLE_SCHEMAS}

    # 1. Countries (reporters + unique partners)
    countries_by_iso: dict[str, dict[str, Any]] = {}
    for code, rep in dataset.get("reporters", {}).items():
        iso3 = rep["iso3"]
        countries_by_iso[iso3] = {
            "iso3": iso3,
            "comtrade_code": str(code),
            "name": rep["name"],
            "lat": rep["lat"],
            "lon": rep["lon"],
            "is_reporter": 1,
            "coord_source": "config.REPORTERS",
        }
    for prof in dataset.get("profiles", []):
        for partner in prof.get("all_partners", []):
            iso3 = partner["exporter_iso3"]
            if iso3 not in countries_by_iso:
                countries_by_iso[iso3] = {
                    "iso3": iso3,
                    "comtrade_code": str(partner.get("exporter_code") or ""),
                    "name": partner["exporter_name"],
                    "lat": partner.get("exporter_lat"),
                    "lon": partner.get("exporter_lon"),
                    "is_reporter": 0,
                    "coord_source": partner.get("coord_source") or "Unavailable",
                }
    rows["countries"] = list(countries_by_iso.values())

    # 2. Commodities
    for code, meta in dataset.get("commodities", {}).items():
        rows["commodities"].append({
            "code": str(code),
            "name": meta["name"],
            "sector": meta["sector"],
        })

    # 3. Country GDP & Country Metrics & Trade Flows
    wb_retrieved = dataset.get("sources", {}).get("worldbank", {}).get("gdp_retrieved_at", "")
    gdp_seen: set[tuple[str, int]] = set()
    for prof in dataset.get("profiles", []):
        iso3 = prof["iso3"]
        yr = int(prof["trade_year"])
        if prof.get("gdp_year") is not None and (iso3, int(prof["gdp_year"])) not in gdp_seen:
            gy = int(prof["gdp_year"])
            gdp_seen.add((iso3, gy))
            rows["country_gdp"].append({
                "iso3": iso3,
                "year": gy,
                "gdp_usd": prof.get("gdp_usd"),
                "source": "World Bank NY.GDP.MKTP.CD",
                "retrieved_at": wb_retrieved,
            })

        cr = prof.get("composite_risk") or {}
        rows["country_metrics"].append({
            "importer_iso3": iso3,
            "commodity_code": prof["commodity_code"],
            "trade_year": yr,
            "gdp_year": int(prof["gdp_year"]) if prof.get("gdp_year") else None,
            "status": prof["status"],
            "reason": prof.get("reason"),
            "total_imports_usd": prof["total_imports_usd"],
            "total_source": prof.get("total_source") or "comtrade_world_partner0",
            "world_reported_usd": prof.get("world_reported_usd"),
            "named_partner_total_usd": prof["named_partner_total_usd"],
            "coverage_pct": prof["coverage_pct"],
            "undisclosed_usd": prof["undisclosed_usd"],
            "undisclosed_share_pct": prof["undisclosed_share_pct"],
            "partner_count": prof["partner_count"],
            "hhi_score": prof.get("hhi_score"),
            "hhi_status": prof["hhi_status"],
            "hhi_reason": prof.get("hhi_reason"),
            "import_to_gdp_pct": prof.get("import_to_gdp_pct"),
            "gdp_note": prof.get("gdp_note"),
            "chokepoint_exposed_share_pct": prof.get("chokepoint_exposed_share_pct"),
            "mapped_route_pct": prof["mapped_route_pct"],
            "alternative_route_pct": prof["alternative_route_pct"],
            "unknown_route_pct": prof["unknown_route_pct"],
            "unknown_route_usd": prof["unknown_route_usd"],
            "composite_risk_score": cr.get("score"),
            "composite_risk_status": cr.get("status") or "incomplete_inputs",
            "composite_risk_reason": cr.get("reason"),
            "composite_risk_formula": cr.get("formula") or "",
            "composite_risk_weights_json": json.dumps(cr.get("weights") or {}, sort_keys=True),
            "composite_risk_inputs_json": json.dumps(cr.get("inputs") or {}, sort_keys=True),
            "route_coverage_warning": cr.get("route_coverage_warning"),
            "is_actual_latest_year": 1 if prof.get("is_actual_latest_year") else 0,
            "actual_latest_year": int(prof.get("actual_latest_year") or yr),
            "chokepoint_latest_date": prof.get("chokepoint_latest_date"),
            "temporal_discrepancy_note": prof.get("temporal_discrepancy_note") or "",
        })

        for partner in prof.get("all_partners", []):
            rows["trade_flows"].append({
                "importer_iso3": iso3,
                "exporter_iso3": partner["exporter_iso3"],
                "commodity_code": prof["commodity_code"],
                "trade_year": yr,
                "exporter_code": partner.get("exporter_code"),
                "value_usd": partner["value_usd"],
                "share_pct": partner["share_pct"],
                "route_status": partner["route_status"],
                "route_label": partner["route_label"],
                "transport_mode": partner["transport_mode"],
                "chokepoints_json": json.dumps(partner.get("chokepoints") or []),
                "alternative_routes_json": json.dumps(partner.get("alternative_routes") or []),
                "assumption_note": partner.get("assumption_note") or "",
            })

    # 4. Chokepoints + Daily
    for cp in dataset.get("chokepoints", []):
        dis = cp.get("disruption") or {}
        rows["chokepoints"].append({
            "portid": cp["portid"],
            "portname": cp["portname"],
            "lat": cp["lat"],
            "lon": cp["lon"],
            "annual_vessel_count_total": cp.get("annual_vessel_count_total"),
            "industry_top1": cp.get("industry_top1"),
            "industry_top2": cp.get("industry_top2"),
            "industry_top3": cp.get("industry_top3"),
            "disruption_status": dis.get("status") or "no_data",
            "disruption_reason": dis.get("reason"),
            "latest_7d_start": dis.get("latest_7d_start"),
            "latest_7d_end": dis.get("latest_7d_end"),
            "latest_7d_avg_transits": dis.get("latest_7d_avg_transits"),
            "latest_7d_avg_capacity": dis.get("latest_7d_avg_capacity"),
            "baseline_start": dis.get("baseline_start") or "",
            "baseline_end": dis.get("baseline_end") or "",
            "baseline_avg_transits": dis.get("baseline_avg_transits"),
            "baseline_avg_capacity": dis.get("baseline_avg_capacity"),
            "pct_change": dis.get("pct_change"),
        })

    for day in dataset.get("chokepoint_daily", []):
        rows["chokepoint_daily"].append({
            "portid": day["portid"],
            "obs_date": day["date"],
            "n_total": day.get("n_total"),
            "n_tanker": day.get("n_tanker"),
            "n_container": day.get("n_container"),
            "n_dry_bulk": day.get("n_dry_bulk"),
            "n_cargo": day.get("n_cargo"),
            "capacity": day.get("capacity"),
        })

    # 5. Route mapping
    label = route_mapping_raw.get("label", "Modelled estimate")
    for r in route_mapping_raw.get("routes", []):
        cmds = r.get("commodity_codes") or ["*"]
        for cmd in cmds:
            rows["route_mapping"].append({
                "origin_iso3": r["origin_iso3"].upper(),
                "destination_iso3": r["destination_iso3"].upper(),
                "commodity_code": str(cmd),
                "route_type": r.get("route_type", "primary"),
                "chokepoints_json": json.dumps(r.get("chokepoints") or []),
                "alternative_routes_json": json.dumps(r.get("alternative_routes") or []),
                "transport_mode": r.get("transport_mode", "maritime"),
                "assumption_note": r.get("assumption_note", ""),
                "label": label,
            })

    # 6. Ingestion runs
    for item in dataset.get("ingestion_statuses", []):
        rows["ingestion_runs"].append({
            "iso3": item["iso3"],
            "commodity_code": item["commodity_code"],
            "year": int(item["year"]),
            "reporter_code": str(item["reporter_code"]),
            "status": item["status"],
            "reason": item.get("reason"),
            "retrieved_at": item["retrieved_at"],
        })

    # 7. Dataset meta (excludes volatile timestamps when content hasn't changed,
    # except actual source retrieval timestamps from dataset['sources'])
    meta_payload = {
        "project": dataset.get("project", PROJECT_NAME),
        "temporal_discrepancy_note": dataset.get("temporal_discrepancy_note"),
        "sources": dataset.get("sources"),
        "actual_latest_years": dataset.get("actual_latest_years"),
        "route_methodology_note": route_mapping_raw.get("methodology_note"),
        "route_label": route_mapping_raw.get("label"),
    }
    rows["dataset_meta"].append({
        "key": "global_metadata",
        "value_json": json.dumps(meta_payload, sort_keys=True),
        "updated_at": dataset.get("generated_at", ""),
    })

    for table, table_rows in rows.items():
        for row in table_rows:
            row["row_hash"] = compute_row_hash(row)

    return rows


def generate_incremental_sql(
    dataset: dict[str, Any],
    route_mapping_raw: dict[str, Any],
    sql_dir: Path,
    manifest_path: Path,
    batch_size: int = 500,
    ignore_manifest: bool = False,
) -> dict[str, Any]:
    """
    Generate idempotent, batched SQL statements ONLY for rows whose primary key is new
    or whose content hash changed since the previous export manifest.
    """
    all_rows = extract_table_rows(dataset, route_mapping_raw)

    prev_manifest: dict[str, str] = {}
    if not ignore_manifest and manifest_path.exists():
        try:
            prev_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            prev_manifest = {}

    new_manifest: dict[str, str] = {}
    statements: list[str] = []
    changed_by_table: dict[str, int] = {}
    skipped_by_table: dict[str, int] = {}
    estimated_writes = 0

    for table, schema in TABLE_SCHEMAS.items():
        pk_cols = schema["pk"]
        cols = schema["columns"]
        idx_count = schema["indexes"]
        changed = 0
        skipped = 0

        for row in all_rows[table]:
            pk_key = f"{table}:" + "|".join(str(row[k]) for k in pk_cols)
            rhash = row["row_hash"]
            new_manifest[pk_key] = rhash

            if prev_manifest.get(pk_key) == rhash:
                skipped += 1
                continue

            statements.append(build_upsert_sql(table, cols, pk_cols, row))
            changed += 1
            estimated_writes += 1 + idx_count

        changed_by_table[table] = changed
        skipped_by_table[table] = skipped

    if sql_dir.exists():
        for old_file in sql_dir.glob("batch_*.sql"):
            old_file.unlink()
    sql_dir.mkdir(parents=True, exist_ok=True)

    batch_files: list[str] = []
    for i in range(0, len(statements), batch_size):
        chunk = statements[i : i + batch_size]
        idx = (i // batch_size) + 1
        batch_path = sql_dir / f"batch_{idx:03d}.sql"
        batch_path.write_text("\n".join(chunk) + "\n", encoding="utf-8")
        batch_files.append(str(batch_path))

    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(new_manifest, indent=2, sort_keys=True), encoding="utf-8")

    return {
        "total_rows_evaluated": sum(len(v) for v in all_rows.values()),
        "changed_rows": sum(changed_by_table.values()),
        "skipped_unchanged_rows": sum(skipped_by_table.values()),
        "estimated_writes_including_indexes": estimated_writes,
        "batch_count": len(batch_files),
        "batch_files": batch_files,
        "changed_by_table": changed_by_table,
        "skipped_by_table": skipped_by_table,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Export GeoTerminal dataset to incremental D1 SQL batches")
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET_PATH)
    parser.add_argument("--sql-dir", type=Path, default=DEFAULT_SQL_DIR)
    parser.add_argument("--target", choices=["local", "remote"], default="local")
    parser.add_argument("--manifest", type=Path, default=None)
    parser.add_argument("--batch-size", type=int, default=500)
    parser.add_argument("--full-seed", action="store_true", help="Ignore manifest and emit all rows")
    args = parser.parse_args()

    manifest_path = args.manifest or default_manifest_for_target(args.target)
    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    route_mapping_raw = json.loads(ROUTE_MAPPING_FILE.read_text(encoding="utf-8"))
    report = generate_incremental_sql(
        dataset=dataset,
        route_mapping_raw=route_mapping_raw,
        sql_dir=args.sql_dir / args.target if args.sql_dir == DEFAULT_SQL_DIR else args.sql_dir,
        manifest_path=manifest_path,
        batch_size=args.batch_size,
        ignore_manifest=args.full_seed,
    )
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
