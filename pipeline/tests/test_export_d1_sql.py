import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from export_d1_sql import default_manifest_for_target, generate_incremental_sql


def _sample_dataset():
    return {
        "project": "GeoTerminal",
        "generated_at": "2026-12-05T12:00:00+00:00",
        "temporal_discrepancy_note": "Trade year differs from chokepoint date.",
        "sources": {"comtrade": {"calls_used_today": 1}, "worldbank": {"gdp_retrieved_at": "2026-12-05T00:00:00Z"}},
        "actual_latest_years": {"IND:270900": "2024"},
        "commodities": {"270900": {"name": "Crude Petroleum Oil", "sector": "Energy"}},
        "reporters": {"699": {"iso3": "IND", "name": "India", "lat": 20.59, "lon": 78.96}},
        "profiles": [
            {
                "iso3": "IND",
                "name": "India",
                "commodity_code": "270900",
                "trade_year": "2024",
                "gdp_year": "2024",
                "gdp_usd": 3.76e12,
                "status": "ok",
                "reason": None,
                "total_imports_usd": 100.0,
                "total_source": "comtrade_world_partner0",
                "world_reported_usd": 100.0,
                "named_partner_total_usd": 100.0,
                "coverage_pct": 100.0,
                "undisclosed_usd": 0.0,
                "undisclosed_share_pct": 0.0,
                "partner_count": 1,
                "hhi_score": 10000.0,
                "hhi_status": "ok",
                "hhi_reason": "100% coverage",
                "import_to_gdp_pct": 0.0027,
                "gdp_note": None,
                "chokepoint_exposed_share_pct": 100.0,
                "mapped_route_pct": 100.0,
                "alternative_route_pct": 0.0,
                "unknown_route_pct": 0.0,
                "unknown_route_usd": 0.0,
                "composite_risk": {"score": 75.0, "status": "ok", "formula": "f", "weights": {}, "inputs": {}},
                "is_actual_latest_year": True,
                "actual_latest_year": "2024",
                "chokepoint_latest_date": "2026-11-29",
                "temporal_discrepancy_note": "Note",
                "all_partners": [
                    {
                        "exporter_code": 682,
                        "exporter_iso3": "SAU",
                        "exporter_name": "Saudi Arabia",
                        "exporter_lat": 23.88,
                        "exporter_lon": 45.07,
                        "coord_source": "WB",
                        "value_usd": 100.0,
                        "share_pct": 100.0,
                        "route_status": "Mapped",
                        "route_label": "Modelled estimate",
                        "transport_mode": "maritime",
                        "chokepoints": ["Strait of Hormuz"],
                        "alternative_routes": [],
                        "assumption_note": "Hormuz",
                    }
                ],
            }
        ],
        "chokepoints": [
            {
                "portid": "chokepoint6",
                "portname": "Strait of Hormuz",
                "lat": 26.3,
                "lon": 56.86,
                "disruption": {"status": "ok", "baseline_start": "2023-01-01", "baseline_end": "2023-11-30"},
            }
        ],
        "chokepoint_daily": [
            {"portid": "chokepoint6", "date": "2026-11-29", "n_total": 2, "capacity": 100.0}
        ],
        "ingestion_statuses": [
            {"iso3": "IND", "commodity_code": "270900", "year": "2024", "reporter_code": "699", "status": "ok", "reason": None, "retrieved_at": "2026-12-05T00:00:00Z"}
        ],
    }


def test_incremental_export_skips_unchanged_rows(tmp_path):
    ds = _sample_dataset()
    rm = {"label": "Modelled estimate", "methodology_note": "m", "routes": []}
    sql_dir = tmp_path / "sql"
    manifest = tmp_path / "manifest.json"

    first = generate_incremental_sql(ds, rm, sql_dir, manifest, batch_size=50)
    assert first["changed_rows"] == 10
    assert first["skipped_unchanged_rows"] == 0
    assert first["batch_count"] == 1
    sql_text = Path(first["batch_files"][0]).read_text(encoding="utf-8")
    assert "WHERE excluded.row_hash IS NOT" in sql_text

    # Second run on unchanged data must write 0 rows
    second = generate_incremental_sql(ds, rm, sql_dir, manifest, batch_size=50)
    assert second["changed_rows"] == 0
    assert second["skipped_unchanged_rows"] == 10
    assert second["estimated_writes_including_indexes"] == 0
    assert second["batch_count"] == 0

    # Changing 1 daily observation emits ONLY that 1 row
    ds["chokepoint_daily"][0]["n_total"] = 5
    third = generate_incremental_sql(ds, rm, sql_dir, manifest, batch_size=50)
    assert third["changed_rows"] == 1
    assert third["changed_by_table"]["chokepoint_daily"] == 1
    assert third["skipped_unchanged_rows"] == 9


def test_local_and_remote_manifests_are_separate():
    local_m = default_manifest_for_target("local")
    remote_m = default_manifest_for_target("remote")
    assert local_m != remote_m
    assert local_m.name == "d1_manifest_local.json"
    assert remote_m.name == "d1_manifest_remote.json"
