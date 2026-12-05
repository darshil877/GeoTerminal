import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

from config import (
    AGGREGATE_PARTNER_CODES,
    COMPOSITE_RISK_FORMULA,
    COMPOSITE_RISK_WEIGHTS,
)


@dataclass(frozen=True)
class BilateralFilterResult:
    partner_totals: dict[int, float]
    world_reported_usd: Optional[float]
    raw_row_count: int
    kept_row_count: int
    dropped_breakdown_rows: int
    dropped_aggregate_rows: int
    excluded_aggregates: list[dict[str, Any]]
    distinct_partner2_codes: list[Any]
    distinct_mot_codes: list[Any]
    distinct_customs_codes: list[Any]


def filter_bilateral_rows(
    rows: list[dict[str, Any]],
    extra_aggregate_codes: Optional[set[int]] = None,
) -> BilateralFilterResult:
    """
    Prevent double counting and aggregate contamination:
    1. Inspect partner2Code, motCode, customsCode across raw rows.
    2. Keep ONLY total rows: partner2Code == 0, motCode == 0, customsCode == "C00".
    3. Record partnerCode == 0 ("World") separately for sanity comparison.
    4. Exclude all aggregate/special partner codes from bilateral totals.
    """
    aggregates = set(AGGREGATE_PARTNER_CODES)
    if extra_aggregate_codes:
        aggregates |= extra_aggregate_codes

    partner_totals: dict[int, float] = {}
    world_reported_usd: Optional[float] = None
    kept_row_count = 0
    dropped_breakdown_rows = 0
    dropped_aggregate_rows = 0
    excluded_aggregates: list[dict[str, Any]] = []

    p2_seen: set[Any] = set()
    mot_seen: set[Any] = set()
    customs_seen: set[Any] = set()

    for row in rows:
        p2 = row.get("partner2Code")
        mot = row.get("motCode")
        customs = row.get("customsCode")
        p2_seen.add(p2)
        mot_seen.add(mot)
        customs_seen.add(customs)

        is_total_row = (
            (p2 is None or int(p2) == 0)
            and (mot is None or int(mot) == 0)
            and (customs is None or str(customs) == "C00")
        )
        if not is_total_row:
            dropped_breakdown_rows += 1
            continue

        p_code_raw = row.get("partnerCode")
        if p_code_raw is None:
            dropped_aggregate_rows += 1
            continue
        p_code = int(p_code_raw)

        val_raw = row.get("primaryValue")
        if val_raw is None:
            continue
        val = float(val_raw)
        if val <= 0:
            continue

        if p_code == 0:
            world_reported_usd = (world_reported_usd or 0.0) + val
            dropped_aggregate_rows += 1
            continue

        if p_code in aggregates:
            dropped_aggregate_rows += 1
            excluded_aggregates.append({"partnerCode": p_code, "primaryValue": val})
            continue

        kept_row_count += 1
        partner_totals[p_code] = partner_totals.get(p_code, 0.0) + val

    return BilateralFilterResult(
        partner_totals=partner_totals,
        world_reported_usd=world_reported_usd,
        raw_row_count=len(rows),
        kept_row_count=kept_row_count,
        dropped_breakdown_rows=dropped_breakdown_rows,
        dropped_aggregate_rows=dropped_aggregate_rows,
        excluded_aggregates=excluded_aggregates,
        distinct_partner2_codes=sorted(p2_seen, key=str),
        distinct_mot_codes=sorted(mot_seen, key=str),
        distinct_customs_codes=sorted(customs_seen, key=str),
    )


def compute_partner_shares(
    partner_totals: dict[Any, float],
    world_total_usd: Optional[float] = None,
) -> tuple[float, float, float, dict[Any, float], dict[Any, float]]:
    """
    Compute total imports (World total if provided, else sum of named partners),
    named partner total, coverage_pct (named / total * 100), shares over total_imports,
    and shares over named_partner_total (for HHI calculation).

    Returns:
        (total_imports_usd, named_partner_total_usd, coverage_pct,
         shares_of_total_pct, shares_of_named_pct)
    """
    positive = {k: float(v) for k, v in partner_totals.items() if v is not None and float(v) > 0}
    named_total = sum(positive.values())
    total_imports = float(world_total_usd) if (world_total_usd is not None and float(world_total_usd) > 0) else named_total

    if total_imports <= 0:
        return 0.0, 0.0, 0.0, {}, {}

    coverage_pct = min(100.0, (named_total / total_imports) * 100.0)
    shares_of_total = {k: (v / total_imports) * 100.0 for k, v in positive.items()}
    shares_of_named = (
        {k: (v / named_total) * 100.0 for k, v in positive.items()}
        if named_total > 0
        else {}
    )
    return total_imports, named_total, round(coverage_pct, 4), shares_of_total, shares_of_named


def evaluate_hhi(
    shares_of_named_pct: dict[Any, float],
    coverage_pct: float,
    min_coverage_pct: float = 95.0,
) -> tuple[Optional[float], str, str]:
    """
    Calculate HHI over named partners only if partner coverage >= min_coverage_pct (95%).
    Below 95%, HHI is unavailable (None) with an explicit reason.
    """
    if coverage_pct <= 0.0 or not shares_of_named_pct:
        return (
            None,
            "confidential_partners",
            "All partner origins reported under confidential/unspecified aggregates (0.00% named coverage; < 95% threshold).",
        )
    if coverage_pct < min_coverage_pct:
        undisclosed_pct = max(0.0, 100.0 - coverage_pct)
        return (
            None,
            "unreliable_low_coverage",
            f"Named partner coverage is {coverage_pct:.2f}% (< {min_coverage_pct:.0f}% reliability threshold); {undisclosed_pct:.2f}% is undisclosed/unspecified.",
        )
    hhi = compute_hhi(shares_of_named_pct)
    return (
        hhi,
        "ok",
        f"Calculated over named bilateral partners ({coverage_pct:.2f}% coverage of World total).",
    )


def compute_hhi(shares_pct: dict[Any, float]) -> Optional[float]:
    """
    Compute Herfindahl-Hirschman Index over ALL partners (0 to 10000).
    Must be called BEFORE trimming to top N suppliers.
    """
    if not shares_pct:
        return None
    hhi = sum(float(s) ** 2 for s in shares_pct.values())
    return round(min(10000.0, max(0.0, hhi)), 2)


def compute_import_to_gdp(
    total_imports_usd: Optional[float],
    gdp_usd: Optional[float],
    trade_year: str,
    gdp_year: Optional[str],
) -> tuple[Optional[float], Optional[str]]:
    """
    Compute commodity import value / GDP * 100 using the SAME year's GDP.
    Never falls back to 1. Missing or mismatched GDP returns (None, reason).
    """
    if total_imports_usd is None or total_imports_usd < 0:
        return None, "Missing or invalid total import value"
    if gdp_usd is None or gdp_usd <= 0:
        return None, f"Missing GDP in current USD for {trade_year}"
    if gdp_year is not None and str(gdp_year) != str(trade_year):
        return None, f"GDP year ({gdp_year}) does not match trade year ({trade_year})"
    return round((float(total_imports_usd) / float(gdp_usd)) * 100.0, 4), None


def load_route_mapping(mapping_file: Path) -> dict[tuple[str, str, str], dict[str, Any]]:
    """
    Load commodity-aware route mapping keyed by (origin_iso3, destination_iso3, commodity_code_or_star).
    """
    data = json.loads(mapping_file.read_text(encoding="utf-8"))
    lookup: dict[tuple[str, str, str], dict[str, Any]] = {}
    for entry in data.get("routes", []):
        origin = entry["origin_iso3"].upper()
        dest = entry["destination_iso3"].upper()
        cmds = entry.get("commodity_codes") or ["*"]
        for cmd in cmds:
            lookup[(origin, dest, str(cmd))] = entry
    return lookup


def resolve_route_exposure(
    origin_iso3: Optional[str],
    destination_iso3: str,
    route_lookup: dict[tuple[str, str, str], dict[str, Any]],
    commodity_code: str = "*",
) -> dict[str, Any]:
    """
    Resolve commodity-aware modelled chokepoint exposure for (origin, destination, commodity).
    - Exact (origin, destination, commodity_code) takes precedence over (origin, destination, '*').
    - When route_type == 'alternative', chokepoints stays [] and alternative_routes holds the options
      so 100% of trade is NEVER double-counted against every alternative chokepoint.
    - Unmapped pairs return route_status='Unknown' and label='Unknown'.
    """
    if not origin_iso3:
        return {
            "route_status": "Unknown",
            "label": "Unknown",
            "chokepoints": [],
            "alternative_routes": [],
            "transport_mode": "unknown",
            "assumption_note": "Origin ISO3 code missing; route cannot be modelled.",
        }

    orig = origin_iso3.upper()
    dest = destination_iso3.upper()
    entry = route_lookup.get((orig, dest, str(commodity_code))) or route_lookup.get(
        (orig, dest, "*")
    )

    if not entry:
        return {
            "route_status": "Unknown",
            "label": "Unknown",
            "chokepoints": [],
            "alternative_routes": [],
            "transport_mode": "unknown",
            "assumption_note": (
                f"Unmapped corridor ({orig} -> {dest}, HS {commodity_code}); "
                "trade data does not report transit route."
            ),
        }

    route_type = entry.get("route_type", "primary")
    if route_type == "alternative":
        return {
            "route_status": "Alternative routes",
            "label": "Modelled estimate (alternatives)",
            "chokepoints": [],
            "alternative_routes": list(entry.get("alternative_routes", [])),
            "transport_mode": entry.get("transport_mode", "maritime"),
            "assumption_note": entry.get("assumption_note", ""),
        }

    return {
        "route_status": "Mapped",
        "label": "Modelled estimate",
        "chokepoints": list(entry.get("chokepoints", [])),
        "alternative_routes": list(entry.get("alternative_routes", [])),
        "transport_mode": entry.get("transport_mode", "maritime"),
        "assumption_note": entry.get("assumption_note", ""),
    }


def compute_chokepoint_disruption(
    daily_rows: list[dict[str, Any]],
    baseline_start: str,
    baseline_end: str,
) -> dict[str, Any]:
    """
    Compare latest 7-day average daily transits (n_total) against a configurable baseline window.
    Shows both date windows explicitly. Returns status='no_data' if either window lacks observations.
    """
    valid = [
        r for r in daily_rows
        if r.get("date") and r.get("n_total") is not None
    ]
    if not valid:
        return {
            "status": "no_data",
            "reason": "No daily transit observations available",
            "latest_7d_start": None,
            "latest_7d_end": None,
            "latest_7d_avg_transits": None,
            "latest_7d_avg_capacity": None,
            "baseline_start": baseline_start,
            "baseline_end": baseline_end,
            "baseline_avg_transits": None,
            "baseline_avg_capacity": None,
            "pct_change": None,
        }

    valid.sort(key=lambda r: r["date"])
    latest_slice = valid[-7:]
    latest_7d_start = latest_slice[0]["date"]
    latest_7d_end = latest_slice[-1]["date"]
    latest_avg = sum(float(r["n_total"]) for r in latest_slice) / len(latest_slice)

    latest_caps = [float(r["capacity"]) for r in latest_slice if r.get("capacity") is not None]
    latest_cap_avg = (sum(latest_caps) / len(latest_caps)) if latest_caps else None

    baseline_slice = [
        r for r in valid if baseline_start <= r["date"] <= baseline_end
    ]
    if not baseline_slice:
        return {
            "status": "no_data",
            "reason": f"No baseline observations in {baseline_start}..{baseline_end}",
            "latest_7d_start": latest_7d_start,
            "latest_7d_end": latest_7d_end,
            "latest_7d_avg_transits": round(latest_avg, 2),
            "latest_7d_avg_capacity": round(latest_cap_avg, 2) if latest_cap_avg is not None else None,
            "baseline_start": baseline_start,
            "baseline_end": baseline_end,
            "baseline_avg_transits": None,
            "baseline_avg_capacity": None,
            "pct_change": None,
        }

    baseline_avg = sum(float(r["n_total"]) for r in baseline_slice) / len(baseline_slice)
    base_caps = [float(r["capacity"]) for r in baseline_slice if r.get("capacity") is not None]
    base_cap_avg = (sum(base_caps) / len(base_caps)) if base_caps else None

    pct_change = (
        round(((latest_avg - baseline_avg) / baseline_avg) * 100.0, 2)
        if baseline_avg > 0
        else None
    )

    return {
        "status": "ok",
        "reason": None,
        "latest_7d_start": latest_7d_start,
        "latest_7d_end": latest_7d_end,
        "latest_7d_days": len(latest_slice),
        "latest_7d_avg_transits": round(latest_avg, 2),
        "latest_7d_avg_capacity": round(latest_cap_avg, 2) if latest_cap_avg is not None else None,
        "baseline_start": baseline_start,
        "baseline_end": baseline_end,
        "baseline_days": len(baseline_slice),
        "baseline_avg_transits": round(baseline_avg, 2),
        "baseline_avg_capacity": round(base_cap_avg, 2) if base_cap_avg is not None else None,
        "pct_change": pct_change,
    }


def compute_composite_risk(
    hhi_score: Optional[float],
    import_to_gdp_pct: Optional[float],
    chokepoint_exposed_share: Optional[float],
) -> dict[str, Any]:
    """
    Compute transparent composite risk score (0..100) with explicit formula, weights, and inputs.
    If any required input is missing, score is None with reason (never invented).
    """
    inputs = {
        "hhi_score": hhi_score,
        "import_to_gdp_pct": import_to_gdp_pct,
        "chokepoint_exposed_share": chokepoint_exposed_share,
    }
    missing = [k for k, v in inputs.items() if v is None]
    if missing:
        return {
            "score": None,
            "status": "incomplete_inputs",
            "reason": f"Missing required inputs: {', '.join(missing)}",
            "formula": COMPOSITE_RISK_FORMULA,
            "weights": dict(COMPOSITE_RISK_WEIGHTS),
            "inputs": inputs,
        }

    hhi_norm = min(max(float(hhi_score) / 10000.0, 0.0), 1.0)
    gdp_norm = min(max(float(import_to_gdp_pct) / 5.0, 0.0), 1.0)
    cp_norm = min(max(float(chokepoint_exposed_share), 0.0), 1.0)

    score = 100.0 * (
        COMPOSITE_RISK_WEIGHTS["hhi_norm"] * hhi_norm
        + COMPOSITE_RISK_WEIGHTS["import_gdp_norm"] * gdp_norm
        + COMPOSITE_RISK_WEIGHTS["chokepoint_exposure"] * cp_norm
    )

    return {
        "score": round(score, 2),
        "status": "ok",
        "reason": None,
        "formula": COMPOSITE_RISK_FORMULA,
        "weights": dict(COMPOSITE_RISK_WEIGHTS),
        "inputs": {
            "hhi_score": round(float(hhi_score), 2),
            "hhi_norm": round(hhi_norm, 4),
            "import_to_gdp_pct": round(float(import_to_gdp_pct), 4),
            "import_gdp_norm": round(gdp_norm, 4),
            "chokepoint_exposed_share": round(cp_norm, 4),
        },
    }
