import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fetch_trade_data import inspect_and_aggregate_year
from metrics import (
    compute_chokepoint_disruption,
    compute_composite_risk,
    compute_hhi,
    compute_import_to_gdp,
    compute_partner_shares,
    evaluate_hhi,
    filter_bilateral_rows,
    resolve_route_exposure,
)


def test_one_supplier_hhi_10000():
    total, named, cov, shares_total, shares_named = compute_partner_shares(
        {682: 500_000_000.0}, world_total_usd=500_000_000.0
    )
    assert total == 500_000_000.0
    assert named == 500_000_000.0
    assert cov == 100.0
    assert shares_total[682] == 100.0
    hhi, status, _ = evaluate_hhi(shares_named, cov)
    assert status == "ok"
    assert hhi == 10000.0


def test_equal_two_suppliers_hhi_5000():
    total, named, cov, shares_total, shares_named = compute_partner_shares(
        {682: 100.0, 784: 100.0}, world_total_usd=200.0
    )
    assert total == 200.0 and named == 200.0 and cov == 100.0
    assert shares_total == {682: 50.0, 784: 50.0}
    assert compute_hhi(shares_named) == 5000.0


def test_hhi_computed_before_top_trimming():
    totals = {1: 50.0, **{i: 50.0 / 9.0 for i in range(2, 11)}}
    _, _, cov, _, shares_named = compute_partner_shares(totals, world_total_usd=100.0)
    hhi, status, _ = evaluate_hhi(shares_named, cov)
    assert status == "ok"
    assert hhi == 2777.78


def test_world_total_used_and_low_coverage_disables_hhi():
    # World total = 1000, named = 600 (60% coverage < 95% threshold)
    total, named, cov, shares_total, shares_named = compute_partner_shares(
        {682: 400.0, 784: 200.0}, world_total_usd=1000.0
    )
    assert total == 1000.0
    assert named == 600.0
    assert cov == 60.0
    # Shares must use World total: 40% and 20% (with 40% undisclosed)
    assert shares_total[682] == 40.0
    assert shares_total[784] == 20.0
    hhi, status, reason = evaluate_hhi(shares_named, cov)
    assert hhi is None
    assert status == "unreliable_low_coverage"
    assert "60.00%" in reason and "40.00%" in reason


def test_95_percent_coverage_computes_hhi_over_named_partners():
    # World = 1000, named = 960 (96% >= 95%)
    total, named, cov, shares_total, shares_named = compute_partner_shares(
        {682: 960.0}, world_total_usd=1000.0
    )
    assert total == 1000.0 and named == 960.0 and cov == 96.0
    assert shares_total[682] == 96.0
    hhi, status, reason = evaluate_hhi(shares_named, cov)
    assert status == "ok"
    assert hhi == 10000.0
    assert "96.00%" in reason


def test_confidential_partners_keeps_world_total_and_gdp_ratio():
    # Like Germany LNG (DEU 271111): World = 232_890_347, only 899 Areas nes
    raw_rows = [
        {"partnerCode": 0, "partner2Code": 0, "motCode": 0, "customsCode": "C00", "primaryValue": 232_890_347.0},
        {"partnerCode": 899, "partner2Code": 0, "motCode": 0, "customsCode": "C00", "primaryValue": 232_890_347.0},
    ]
    prof = inspect_and_aggregate_year(
        rows_for_year=raw_rows,
        reporter_iso3="DEU",
        reporter_name="Germany",
        reporter_coords=(51.1657, 10.4515),
        cmd_code="271111",
        cmd_meta={"name": "Liquefied Natural Gas (LNG)", "sector": "Energy"},
        trade_year="2024",
        gdp_map={("DEU", "2024"): 4_659_929_000_000.0},
        partner_ref={},
        aggregate_codes={0, 899},
        wb_coords={},
        route_lookup={},
    )
    assert prof["status"] == "confidential_partners"
    assert prof["total_imports_usd"] == 232_890_347.0
    assert prof["named_partner_total_usd"] == 0.0
    assert prof["coverage_pct"] == 0.0
    assert prof["undisclosed_usd"] == 232_890_347.0
    assert prof["undisclosed_share_pct"] == 100.0
    assert prof["hhi_score"] is None
    assert prof["hhi_status"] == "confidential_partners"
    assert prof["import_to_gdp_pct"] is not None and prof["import_to_gdp_pct"] > 0


def test_zero_total_and_empty():
    total, named, cov, shares_total, shares_named = compute_partner_shares(
        {682: 0.0, 784: -5.0}, world_total_usd=0.0
    )
    assert total == 0.0 and named == 0.0 and cov == 0.0
    assert shares_total == {} and shares_named == {}
    assert compute_hhi(shares_named) is None


def test_import_to_gdp_normal_and_missing_gdp():
    ratio, reason = compute_import_to_gdp(100_000_000.0, 2_000_000_000.0, "2024", "2024")
    assert ratio == 5.0 and reason is None

    ratio_missing, reason_missing = compute_import_to_gdp(100_000_000.0, None, "2024", None)
    assert ratio_missing is None and "Missing GDP" in reason_missing

    ratio_zero, reason_zero = compute_import_to_gdp(100_000_000.0, 0.0, "2024", "2024")
    assert ratio_zero is None and "Missing GDP" in reason_zero

    ratio_mismatch, reason_mismatch = compute_import_to_gdp(100.0, 1000.0, "2024", "2023")
    assert ratio_mismatch is None and "does not match" in reason_mismatch


def test_filter_bilateral_rows_prevents_double_counting_and_aggregates():
    rows = [
        {"partnerCode": 0, "partner2Code": 0, "motCode": 0, "customsCode": "C00", "primaryValue": 1000.0},
        {"partnerCode": 899, "partner2Code": 0, "motCode": 0, "customsCode": "C00", "primaryValue": 50.0},
        {"partnerCode": 682, "partner2Code": 0, "motCode": 0, "customsCode": "C00", "primaryValue": 600.0},
        {"partnerCode": 682, "partner2Code": 0, "motCode": 1000, "customsCode": "C00", "primaryValue": 600.0},
        {"partnerCode": 682, "partner2Code": 784, "motCode": 0, "customsCode": "C00", "primaryValue": 120.0},
        {"partnerCode": 682, "partner2Code": 0, "motCode": 0, "customsCode": "C01", "primaryValue": 80.0},
        {"partnerCode": 490, "partner2Code": 0, "motCode": 0, "customsCode": "C00", "primaryValue": 350.0},
    ]
    res = filter_bilateral_rows(rows)
    assert res.world_reported_usd == 1000.0
    assert res.partner_totals == {682: 600.0, 490: 350.0}
    assert res.dropped_breakdown_rows == 3
    assert res.dropped_aggregate_rows == 2
    assert len(res.excluded_aggregates) == 1
    assert res.excluded_aggregates[0]["partnerCode"] == 899


def test_commodity_aware_route_exposure_and_alternatives():
    lookup = {
        ("ARE", "JPN", "*"): {
            "origin_iso3": "ARE",
            "destination_iso3": "JPN",
            "route_type": "primary",
            "chokepoints": ["Strait of Hormuz", "Malacca Strait"],
            "alternative_routes": [],
            "transport_mode": "maritime",
            "assumption_note": "Persian Gulf via Hormuz & Malacca",
        },
        ("USA", "JPN", "270900"): {
            "origin_iso3": "USA",
            "destination_iso3": "JPN",
            "route_type": "alternative",
            "chokepoints": [],
            "alternative_routes": [["Cape of Good Hope", "Malacca Strait"], ["Panama Canal"]],
            "transport_mode": "maritime",
            "assumption_note": "VLCC crude cannot transit Panama",
        },
    }
    mapped = resolve_route_exposure("ARE", "JPN", lookup, commodity_code="270900")
    assert mapped["route_status"] == "Mapped"
    assert mapped["label"] == "Modelled estimate"
    assert mapped["chokepoints"] == ["Strait of Hormuz", "Malacca Strait"]

    alt_crude = resolve_route_exposure("USA", "JPN", lookup, commodity_code="270900")
    assert alt_crude["route_status"] == "Alternative routes"
    assert alt_crude["chokepoints"] == []
    assert len(alt_crude["alternative_routes"]) == 2

    unknown = resolve_route_exposure("BRA", "GBR", lookup, commodity_code="270900")
    assert unknown["route_status"] == "Unknown"
    assert unknown["label"] == "Unknown"
    assert unknown["chokepoints"] == []


def test_chokepoint_disruption_7d_vs_baseline():
    daily = (
        [{"date": f"2023-06-0{d}", "n_total": 100, "capacity": 1000} for d in range(1, 8)]
        + [{"date": f"2026-11-0{d}", "n_total": 60, "capacity": 500} for d in range(1, 8)]
    )
    res = compute_chokepoint_disruption(daily, "2023-01-01", "2023-11-30")
    assert res["status"] == "ok"
    assert res["baseline_avg_transits"] == 100.0
    assert res["latest_7d_avg_transits"] == 60.0
    assert res["pct_change"] == -40.0


def test_composite_risk_formula_and_missing_inputs():
    ok = compute_composite_risk(hhi_score=5000.0, import_to_gdp_pct=2.5, chokepoint_exposed_share=0.8)
    assert ok["status"] == "ok"
    assert ok["score"] == 57.5
    assert "formula" in ok and "weights" in ok and "inputs" in ok

    missing = compute_composite_risk(hhi_score=None, import_to_gdp_pct=2.5, chokepoint_exposed_share=0.8)
    assert missing["status"] == "incomplete_inputs"
    assert missing["score"] is None
    assert "hhi_score" in missing["reason"]
