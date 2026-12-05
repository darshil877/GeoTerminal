import argparse
import json
import logging
from datetime import datetime, timezone
from typing import Any

from comtrade_client import ComtradeClient
from config import (
    CHOKEPOINT_BASELINE_END,
    CHOKEPOINT_BASELINE_START,
    COMMODITIES,
    HHI_MIN_COVERAGE_PCT,
    LATEST_N_YEARS,
    OUTPUT_DIR,
    PORTWATCH_KEEP_DAYS,
    PROJECT_NAME,
    REPORTERS,
    ROUTE_MAPPING_FILE,
    TARGET_YEARS,
    TOP_SUPPLIERS_LIMIT,
)
from metrics import (
    compute_composite_risk,
    compute_import_to_gdp,
    compute_partner_shares,
    evaluate_hhi,
    filter_bilateral_rows,
    load_route_mapping,
    resolve_route_exposure,
)
from portwatch_client import PortWatchClient
from worldbank_client import WorldBankClient

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(PROJECT_NAME)

TEMPORAL_DISCREPANCY_NOTE = (
    "Annual UN Comtrade trade values (trade_year) are historical calendar-year totals "
    "and do NOT reflect current IMF PortWatch shipping flows (chokepoint_latest_date)."
)


def inspect_and_aggregate_year(
    rows_for_year: list[dict[str, Any]],
    reporter_iso3: str,
    reporter_name: str,
    reporter_coords: tuple[float, float],
    cmd_code: str,
    cmd_meta: dict[str, Any],
    trade_year: str,
    gdp_map: dict[tuple[str, str], float],
    partner_ref: dict[int, dict[str, Any]],
    aggregate_codes: set[int],
    wb_coords: dict[str, dict[str, Any]],
    route_lookup: dict[tuple[str, str, str], dict[str, Any]],
    chokepoint_latest_date: str | None = None,
) -> dict[str, Any]:
    """
    Use partnerCode=0 World total for total_imports_usd and import-to-GDP.
    Keep named_partner_total_usd and coverage_pct, mark HHI unavailable below 95% coverage,
    and preserve confidential_partners rows (e.g. Germany LNG) with their World total.
    """
    filtered = filter_bilateral_rows(rows_for_year, extra_aggregate_codes=aggregate_codes)

    world_total = filtered.world_reported_usd
    named_sum = sum(filtered.partner_totals.values())
    has_world_total = world_total is not None and world_total > 0

    if not filtered.partner_totals and not has_world_total:
        return {
            "status": "no_data",
            "reason": (
                f"No World total and no positive bilateral partner rows after filtering "
                f"(raw_rows={filtered.raw_row_count}, dropped_breakdown={filtered.dropped_breakdown_rows}, "
                f"dropped_aggregates={filtered.dropped_aggregate_rows})"
            ),
            "trade_year": trade_year,
            "diagnostics": {
                "raw_row_count": filtered.raw_row_count,
                "kept_row_count": filtered.kept_row_count,
                "dropped_breakdown_rows": filtered.dropped_breakdown_rows,
                "dropped_aggregate_rows": filtered.dropped_aggregate_rows,
                "distinct_partner2_codes": filtered.distinct_partner2_codes,
                "distinct_mot_codes": filtered.distinct_mot_codes,
                "distinct_customs_codes": filtered.distinct_customs_codes,
                "world_reported_usd": filtered.world_reported_usd,
            },
        }

    total_imports, named_total, coverage_pct, shares_of_total, shares_of_named = compute_partner_shares(
        filtered.partner_totals, world_total_usd=world_total
    )
    undisclosed_usd = max(0.0, round(total_imports - named_total, 2))
    undisclosed_share_pct = max(0.0, round(100.0 - coverage_pct, 4))

    hhi, hhi_status, hhi_reason = evaluate_hhi(
        shares_of_named, coverage_pct, min_coverage_pct=HHI_MIN_COVERAGE_PCT
    )

    gdp_usd = gdp_map.get((reporter_iso3, trade_year))
    gdp_year = trade_year if gdp_usd is not None else None
    import_to_gdp_pct, gdp_reason = compute_import_to_gdp(
        total_imports, gdp_usd, trade_year=trade_year, gdp_year=gdp_year
    )

    sorted_partners = sorted(
        filtered.partner_totals.items(), key=lambda kv: kv[1], reverse=True
    )

    all_partners: list[dict[str, Any]] = []
    primary_cp_value = 0.0
    alternative_cp_value = 0.0
    unknown_route_value = 0.0
    mapped_primary_value = 0.0

    for p_code, val_usd in sorted_partners:
        p_meta = partner_ref.get(p_code, {})
        p_iso3 = (p_meta.get("iso3") or f"P{p_code}").strip()
        p_name = p_meta.get("name") or f"Partner {p_code}"
        coord = wb_coords.get(p_iso3)
        route = resolve_route_exposure(
            p_iso3, reporter_iso3, route_lookup, commodity_code=cmd_code
        )

        if route["route_status"] == "Mapped":
            mapped_primary_value += val_usd
            if route["chokepoints"]:
                primary_cp_value += val_usd
        elif route["route_status"] == "Alternative routes":
            alternative_cp_value += val_usd
        else:
            unknown_route_value += val_usd

        all_partners.append({
            "exporter_code": p_code,
            "exporter_iso3": p_iso3,
            "exporter_name": p_name,
            "exporter_lat": coord["lat"] if coord else None,
            "exporter_lon": coord["lon"] if coord else None,
            "coord_source": coord["coord_source"] if coord else "Unavailable",
            "value_usd": round(val_usd, 2),
            "share_pct": round(shares_of_total[p_code], 4),
            "chokepoints": route["chokepoints"],
            "alternative_routes": route["alternative_routes"],
            "route_status": route["route_status"],
            "route_label": route["label"],
            "transport_mode": route["transport_mode"],
            "assumption_note": route["assumption_note"],
        })

    mapped_route_pct = round((mapped_primary_value / total_imports) * 100.0, 2) if total_imports > 0 else 0.0
    alternative_route_pct = round((alternative_cp_value / total_imports) * 100.0, 2) if total_imports > 0 else 0.0
    unknown_route_pct = round((unknown_route_value / total_imports) * 100.0, 2) if total_imports > 0 else 0.0
    primary_cp_share = (primary_cp_value / total_imports) if total_imports > 0 else None

    composite_risk = compute_composite_risk(
        hhi_score=hhi,
        import_to_gdp_pct=import_to_gdp_pct,
        chokepoint_exposed_share=primary_cp_share,
    )
    if (unknown_route_pct + undisclosed_share_pct) >= 50.0:
        composite_risk["route_coverage_warning"] = (
            f"{unknown_route_pct:.2f}% of trade has Unknown routes and {undisclosed_share_pct:.2f}% "
            f"has Undisclosed partners; unmapped/undisclosed trade must not be interpreted as low transit risk."
        )

    is_confidential = (named_sum <= 0 and has_world_total)
    profile_status = "confidential_partners" if is_confidential else "ok"
    profile_reason = (
        f"World import total (${total_imports:,.0f}) reported under confidential/unspecified partner aggregates (e.g. Areas, nes); 0 named partners."
        if is_confidential
        else None
    )

    return {
        "status": profile_status,
        "reason": profile_reason,
        "iso3": reporter_iso3,
        "name": reporter_name,
        "lat": reporter_coords[0],
        "lon": reporter_coords[1],
        "commodity_code": cmd_code,
        "commodity_name": cmd_meta["name"],
        "sector": cmd_meta["sector"],
        "trade_year": trade_year,
        "gdp_year": gdp_year,
        "gdp_usd": round(gdp_usd, 2) if gdp_usd is not None else None,
        "gdp_note": gdp_reason,
        "chokepoint_latest_date": chokepoint_latest_date,
        "temporal_discrepancy_note": TEMPORAL_DISCREPANCY_NOTE,
        "total_imports_usd": round(total_imports, 2),
        "total_source": "comtrade_world_partner0" if has_world_total else "named_partner_sum_fallback",
        "world_reported_usd": round(world_total, 2) if has_world_total else None,
        "named_partner_total_usd": round(named_total, 2),
        "coverage_pct": coverage_pct,
        "undisclosed_usd": undisclosed_usd,
        "undisclosed_share_pct": undisclosed_share_pct,
        "undisclosed_label": "Undisclosed / unspecified",
        "partner_count": len(all_partners),
        "hhi_score": hhi,
        "hhi_status": hhi_status,
        "hhi_reason": hhi_reason,
        "import_to_gdp_pct": import_to_gdp_pct,
        "chokepoint_exposed_share_pct": (
            round(primary_cp_share * 100.0, 2) if primary_cp_share is not None else None
        ),
        "mapped_route_pct": mapped_route_pct,
        "alternative_route_pct": alternative_route_pct,
        "unknown_route_pct": unknown_route_pct,
        "unknown_route_usd": round(unknown_route_value, 2),
        "composite_risk": composite_risk,
        "top_suppliers": all_partners[:TOP_SUPPLIERS_LIMIT],
        "all_partners": all_partners,
        "diagnostics": {
            "raw_row_count": filtered.raw_row_count,
            "kept_row_count": filtered.kept_row_count,
            "dropped_breakdown_rows": filtered.dropped_breakdown_rows,
            "dropped_aggregate_rows": filtered.dropped_aggregate_rows,
            "excluded_aggregates": filtered.excluded_aggregates,
            "distinct_partner2_codes": filtered.distinct_partner2_codes,
            "distinct_mot_codes": filtered.distinct_mot_codes,
            "distinct_customs_codes": filtered.distinct_customs_codes,
        },
    }


def estimate_d1_rows_written(dataset: dict[str, Any]) -> dict[str, Any]:
    partner_isos = {
        p["exporter_iso3"]
        for prof in dataset.get("profiles", [])
        for p in prof.get("all_partners", [])
    }
    total_country_rows = len(set(v["iso3"] for v in dataset.get("reporters", {}).values()) | partner_isos)
    commodities_rows = len(dataset.get("commodities", {}))
    trade_flow_rows = sum(len(prof.get("all_partners", [])) for prof in dataset.get("profiles", []))
    country_gdp_rows = len(dataset.get("profiles", []))
    chokepoint_rows = len(dataset.get("chokepoints", []))
    chokepoint_daily_rows = len(dataset.get("chokepoint_daily", []))
    route_mapping_rows = len(json.loads(ROUTE_MAPPING_FILE.read_text(encoding="utf-8")).get("routes", []))
    ingestion_run_rows = len(dataset.get("ingestion_statuses", []))

    breakdown = {
        "countries": {"rows": total_country_rows, "indexes": 0, "total_writes": total_country_rows},
        "commodities": {"rows": commodities_rows, "indexes": 0, "total_writes": commodities_rows},
        "trade_flows": {"rows": trade_flow_rows, "indexes": 2, "total_writes": trade_flow_rows * 3},
        "country_gdp": {"rows": country_gdp_rows, "indexes": 1, "total_writes": country_gdp_rows * 2},
        "chokepoints": {"rows": chokepoint_rows, "indexes": 0, "total_writes": chokepoint_rows},
        "chokepoint_daily": {"rows": chokepoint_daily_rows, "indexes": 1, "total_writes": chokepoint_daily_rows * 2},
        "route_mapping": {"rows": route_mapping_rows, "indexes": 1, "total_writes": route_mapping_rows * 2},
        "ingestion_runs": {"rows": ingestion_run_rows, "indexes": 1, "total_writes": ingestion_run_rows * 2},
    }
    total_table_rows = sum(v["rows"] for v in breakdown.values())
    total_writes_with_indexes = sum(v["total_writes"] for v in breakdown.values())
    return {
        "total_table_rows": total_table_rows,
        "total_writes_including_indexes": total_writes_with_indexes,
        "free_tier_daily_limit": 100000,
        "pct_of_daily_limit": round((total_writes_with_indexes / 100000.0) * 100.0, 2),
        "by_table": breakdown,
    }


def run_small_test(refresh: bool = False) -> dict[str, Any]:
    logger.info("Starting SMALL verification test (IND, JPN, HS 270900 + ARE/SAU check)...")
    comtrade = ComtradeClient(refresh=refresh)
    wb = WorldBankClient(refresh=refresh)
    portwatch = PortWatchClient(refresh=refresh)

    partner_ref, aggregate_codes, pa_retrieved = comtrade.fetch_partner_areas()
    wb_coords, coords_retrieved = wb.fetch_country_coordinates()
    gdp_map, gdp_retrieved = wb.fetch_gdp_series(["IND", "JPN", "ARE", "SAU"])
    route_lookup = load_route_mapping(ROUTE_MAPPING_FILE)
    pw_data = portwatch.build_chokepoint_dataset(
        baseline_start=CHOKEPOINT_BASELINE_START,
        baseline_end=CHOKEPOINT_BASELINE_END,
        keep_days=PORTWATCH_KEEP_DAYS,
    )

    test_reporters = {"699": REPORTERS["699"], "392": REPORTERS["392"]}
    test_year = "2024"
    cmd_code = "270900"
    cmd_meta = COMMODITIES[cmd_code]

    results: dict[str, Any] = {}
    for rep_code, rep_info in test_reporters.items():
        resp = comtrade.fetch_annual_imports(rep_code, cmd_code, [test_year])
        rows = resp["rows"]
        profile = inspect_and_aggregate_year(
            rows_for_year=rows,
            reporter_iso3=rep_info["iso3"],
            reporter_name=rep_info["name"],
            reporter_coords=(rep_info["lat"], rep_info["lon"]),
            cmd_code=cmd_code,
            cmd_meta=cmd_meta,
            trade_year=test_year,
            gdp_map=gdp_map,
            partner_ref=partner_ref,
            aggregate_codes=aggregate_codes,
            wb_coords=wb_coords,
            route_lookup=route_lookup,
            chokepoint_latest_date=pw_data["latest_observation_date"],
        )
        results[rep_info["iso3"]] = {
            "comtrade_meta": {
                "count": resp["count"],
                "raw_rows_returned": len(rows),
                "truncated": resp["truncated"],
                "from_cache": resp["from_cache"],
                "retrieved_at": resp["retrieved_at"],
            },
            "sample_raw_rows": rows[:5],
            "profile": profile,
        }

    are_sau_check: dict[str, Any] = {}
    for rep_code in ("784", "682"):
        rep_info = REPORTERS[rep_code]
        try:
            resp = comtrade.fetch_annual_imports(rep_code, cmd_code, TARGET_YEARS)
            years_present = sorted({str(r.get("period")) for r in resp["rows"] if r.get("period")})
            are_sau_check[rep_info["iso3"]] = {
                "status": "ok" if resp["rows"] else "no_data",
                "years_checked": TARGET_YEARS,
                "years_with_rows": years_present,
                "raw_row_count": len(resp["rows"]),
                "sample_row": resp["rows"][0] if resp["rows"] else None,
            }
        except Exception as exc:
            are_sau_check[rep_info["iso3"]] = {"status": "failed", "reason": str(exc)}

    summary = {
        "mode": "small_test",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "temporal_discrepancy_note": TEMPORAL_DISCREPANCY_NOTE,
        "sources": {
            "comtrade_partner_areas_retrieved_at": pa_retrieved,
            "worldbank_coords_retrieved_at": coords_retrieved,
            "worldbank_gdp_retrieved_at": gdp_retrieved,
            "portwatch_metadata_retrieved_at": pw_data["metadata_retrieved_at"],
            "portwatch_daily_retrieved_at": pw_data["daily_retrieved_at"],
        },
        "trade_results": results,
        "are_sau_audit": are_sau_check,
        "portwatch_summary": {
            "chokepoint_count": len(pw_data["chokepoints"]),
            "daily_rows_retained": len(pw_data["daily_rows"]),
            "latest_observation_date": pw_data["latest_observation_date"],
            "baseline_period": pw_data["baseline_period"],
            "sample_chokepoints": [
                cp for cp in pw_data["chokepoints"]
                if cp["portname"] in ("Strait of Hormuz", "Bab el-Mandeb Strait", "Suez Canal", "Malacca Strait")
            ],
        },
    }

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    out_file = OUTPUT_DIR / "small_test_report.json"
    out_file.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    logger.info("Saved small test report to %s", out_file)
    return summary


def run_full_pipeline(refresh: bool = False) -> dict[str, Any]:
    logger.info(
        "Starting FULL pipeline (%d reporters x %d commodities x %s)...",
        len(REPORTERS),
        len(COMMODITIES),
        TARGET_YEARS,
    )
    comtrade = ComtradeClient(refresh=refresh)
    wb = WorldBankClient(refresh=refresh)
    portwatch = PortWatchClient(refresh=refresh)

    calls_before = comtrade.quota_tracker.get_used_today()

    partner_ref, aggregate_codes, pa_retrieved = comtrade.fetch_partner_areas()
    wb_coords, coords_retrieved = wb.fetch_country_coordinates()
    iso3_list = [info["iso3"] for info in REPORTERS.values()]
    gdp_map, gdp_retrieved = wb.fetch_gdp_series(iso3_list)
    route_lookup = load_route_mapping(ROUTE_MAPPING_FILE)
    pw_data = portwatch.build_chokepoint_dataset()

    ingestion_statuses: list[dict[str, Any]] = []
    profiles: list[dict[str, Any]] = []
    truncated_calls: list[dict[str, Any]] = []
    actual_latest_years: dict[str, str] = {}

    for cmd_code, cmd_meta in COMMODITIES.items():
        for rep_code, rep_info in REPORTERS.items():
            try:
                resp = comtrade.fetch_annual_imports(rep_code, cmd_code, TARGET_YEARS)
                if resp.get("truncated"):
                    truncated_calls.append({
                        "iso3": rep_info["iso3"],
                        "commodity_code": cmd_code,
                        "count": resp.get("count"),
                    })

                rows_by_year: dict[str, list[dict[str, Any]]] = {}
                for r in resp["rows"]:
                    yr = str(r.get("period") or "").strip()
                    if yr:
                        rows_by_year.setdefault(yr, []).append(r)

                available_years = sorted(rows_by_year.keys(), reverse=True)[:LATEST_N_YEARS]
                if available_years:
                    actual_latest_years[f"{rep_info['iso3']}:{cmd_code}"] = available_years[0]

                for yr in TARGET_YEARS:
                    if yr not in rows_by_year:
                        ingestion_statuses.append({
                            "reporter_code": rep_code,
                            "iso3": rep_info["iso3"],
                            "commodity_code": cmd_code,
                            "year": yr,
                            "status": "no_data",
                            "reason": f"UN Comtrade returned 0 rows for period {yr}",
                            "retrieved_at": resp["retrieved_at"],
                        })
                        continue

                    if yr not in available_years:
                        continue

                    profile = inspect_and_aggregate_year(
                        rows_for_year=rows_by_year[yr],
                        reporter_iso3=rep_info["iso3"],
                        reporter_name=rep_info["name"],
                        reporter_coords=(rep_info["lat"], rep_info["lon"]),
                        cmd_code=cmd_code,
                        cmd_meta=cmd_meta,
                        trade_year=yr,
                        gdp_map=gdp_map,
                        partner_ref=partner_ref,
                        aggregate_codes=aggregate_codes,
                        wb_coords=wb_coords,
                        route_lookup=route_lookup,
                        chokepoint_latest_date=pw_data["latest_observation_date"],
                    )
                    profile["is_actual_latest_year"] = (yr == available_years[0])
                    profile["actual_latest_year"] = available_years[0]

                    ingestion_statuses.append({
                        "reporter_code": rep_code,
                        "iso3": rep_info["iso3"],
                        "commodity_code": cmd_code,
                        "year": yr,
                        "status": profile["status"],
                        "reason": profile.get("reason"),
                        "retrieved_at": resp["retrieved_at"],
                    })
                    if profile["status"] in ("ok", "confidential_partners"):
                        profiles.append(profile)
            except Exception as exc:
                logger.error(
                    "Failed Comtrade fetch for %s (%s) / %s: %s",
                    rep_info["iso3"],
                    rep_code,
                    cmd_code,
                    exc,
                )
                for yr in TARGET_YEARS:
                    ingestion_statuses.append({
                        "reporter_code": rep_code,
                        "iso3": rep_info["iso3"],
                        "commodity_code": cmd_code,
                        "year": yr,
                        "status": "failed",
                        "reason": str(exc),
                        "retrieved_at": datetime.now(timezone.utc).isoformat(),
                    })

    calls_after = comtrade.quota_tracker.get_used_today()

    dataset = {
        "project": PROJECT_NAME,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "temporal_discrepancy_note": TEMPORAL_DISCREPANCY_NOTE,
        "sources": {
            "comtrade": {
                "endpoint": "https://comtradeapi.un.org/data/v1/get/C/A/HS",
                "partner_areas_retrieved_at": pa_retrieved,
                "calls_used_this_run": calls_after - calls_before,
                "calls_used_today": calls_after,
                "daily_limit": comtrade.quota_tracker.daily_limit,
                "truncated_responses": truncated_calls,
            },
            "worldbank": {
                "indicator": "NY.GDP.MKTP.CD",
                "gdp_retrieved_at": gdp_retrieved,
                "coords_retrieved_at": coords_retrieved,
            },
            "portwatch": {
                "source": pw_data["source"],
                "metadata_retrieved_at": pw_data["metadata_retrieved_at"],
                "daily_retrieved_at": pw_data["daily_retrieved_at"],
                "latest_observation_date": pw_data["latest_observation_date"],
                "baseline_period": pw_data["baseline_period"],
            },
        },
        "commodities": COMMODITIES,
        "reporters": REPORTERS,
        "actual_latest_years": actual_latest_years,
        "profiles": profiles,
        "chokepoints": pw_data["chokepoints"],
        "chokepoint_daily": pw_data["daily_rows"],
        "ingestion_statuses": ingestion_statuses,
    }
    dataset["d1_write_estimate"] = estimate_d1_rows_written(dataset)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    out_file = OUTPUT_DIR / "geoterminal_dataset.json"
    out_file.write_text(json.dumps(dataset, indent=2), encoding="utf-8")
    logger.info("Saved full dataset to %s (%d profiles)", out_file, len(profiles))
    return dataset


def main() -> None:
    parser = argparse.ArgumentParser(description="GeoTerminal real-data ingestion pipeline")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--test-small", action="store_true", help="Run small test (IND, JPN, 270900, 1 year + ARE/SAU)")
    group.add_argument("--full", action="store_true", help="Run full 15x8x3 pipeline")
    parser.add_argument("--refresh", action="store_true", help="Ignore local raw cache and re-fetch")
    args = parser.parse_args()

    if args.test_small:
        run_small_test(refresh=args.refresh)
    else:
        run_full_pipeline(refresh=args.refresh)


if __name__ == "__main__":
    main()
