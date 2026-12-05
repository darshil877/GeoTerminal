from datetime import datetime, timedelta, timezone
from typing import Any

from config import (
    BACKOFF_BASE_SEC,
    CACHE_DIR,
    CHOKEPOINT_BASELINE_END,
    CHOKEPOINT_BASELINE_START,
    MAX_RETRIES,
    PORTWATCH_CHOKEPOINTS_URL,
    PORTWATCH_DAILY_URL,
    PORTWATCH_KEEP_DAYS,
    PORTWATCH_MIN_INTERVAL_SEC,
    REQUEST_TIMEOUT_SEC,
)
from http_cache import RateLimiter, cached_get_json
from metrics import compute_chokepoint_disruption


class PortWatchClient:
    def __init__(self, refresh: bool = False) -> None:
        self.refresh = refresh
        self.rate_limiter = RateLimiter(PORTWATCH_MIN_INTERVAL_SEC)

    def fetch_chokepoints_metadata(self) -> tuple[list[dict[str, Any]], str]:
        """Fetch all 28 IMF PortWatch chokepoint definitions and coordinates."""
        params = {
            "where": "1=1",
            "outFields": (
                "portid,portname,fullname,lat,lon,vessel_count_total,"
                "vessel_count_tanker,vessel_count_container,industry_top1,industry_top2,industry_top3"
            ),
            "orderByFields": "portid ASC",
            "returnGeometry": "false",
            "f": "json",
        }
        payload, _, retrieved_at = cached_get_json(
            url=PORTWATCH_CHOKEPOINTS_URL,
            cache_dir=CACHE_DIR,
            namespace="portwatch_chokepoints",
            params=params,
            rate_limiter=self.rate_limiter,
            timeout_sec=REQUEST_TIMEOUT_SEC,
            max_retries=MAX_RETRIES,
            backoff_base_sec=BACKOFF_BASE_SEC,
            refresh=self.refresh,
        )
        if "error" in payload:
            raise RuntimeError(f"PortWatch chokepoints API error: {payload['error']}")

        chokepoints = [f["attributes"] for f in payload.get("features", [])]
        return chokepoints, retrieved_at

    def fetch_daily_transits_paginated(
        self,
        start_date: str = CHOKEPOINT_BASELINE_START,
        page_size: int = 2000,
    ) -> tuple[list[dict[str, Any]], str]:
        """
        Paginate IMF PortWatch Daily_Chokepoints_Data using resultOffset / resultRecordCount
        and exceededTransferLimit until all matching rows from start_date onward are retrieved.
        """
        all_rows: list[dict[str, Any]] = []
        offset = 0
        latest_retrieved = ""

        while True:
            params = {
                "where": f"date >= '{start_date}'",
                "outFields": (
                    "date,year,month,day,portid,portname,"
                    "n_container,n_dry_bulk,n_general_cargo,n_roro,n_tanker,n_cargo,n_total,"
                    "capacity_container,capacity_tanker,capacity_cargo,capacity"
                ),
                "orderByFields": "portid ASC, date ASC",
                "resultOffset": offset,
                "resultRecordCount": page_size,
                "f": "json",
            }
            payload, _, retrieved_at = cached_get_json(
                url=PORTWATCH_DAILY_URL,
                cache_dir=CACHE_DIR,
                namespace="portwatch_daily",
                params=params,
                rate_limiter=self.rate_limiter,
                timeout_sec=REQUEST_TIMEOUT_SEC,
                max_retries=MAX_RETRIES,
                backoff_base_sec=BACKOFF_BASE_SEC,
                refresh=self.refresh,
                cache_key_suffix=f"off{offset}",
            )
            latest_retrieved = retrieved_at

            if "error" in payload:
                raise RuntimeError(f"PortWatch daily API error at offset {offset}: {payload['error']}")

            features = payload.get("features", [])
            for feat in features:
                all_rows.append(feat["attributes"])

            exceeded = bool(payload.get("exceededTransferLimit"))
            if not exceeded or len(features) == 0:
                break
            offset += len(features)

        return all_rows, latest_retrieved

    def build_chokepoint_dataset(
        self,
        baseline_start: str = CHOKEPOINT_BASELINE_START,
        baseline_end: str = CHOKEPOINT_BASELINE_END,
        keep_days: int = PORTWATCH_KEEP_DAYS,
    ) -> dict[str, Any]:
        """
        Fetch chokepoints + paginated daily transits, compute 7-day vs baseline disruption,
        and retain recent daily rows (default 400 days) plus precomputed baselines.
        """
        meta_rows, meta_retrieved = self.fetch_chokepoints_metadata()
        daily_rows, daily_retrieved = self.fetch_daily_transits_paginated(
            start_date=baseline_start
        )

        by_port: dict[str, list[dict[str, Any]]] = {}
        for row in daily_rows:
            pid = row.get("portid")
            if pid:
                by_port.setdefault(pid, []).append(row)

        all_dates = [r["date"] for r in daily_rows if r.get("date")]
        max_date_str = max(all_dates) if all_dates else None
        cutoff_str = None
        if max_date_str:
            max_dt = datetime.strptime(max_date_str, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            cutoff_str = (max_dt - timedelta(days=keep_days)).strftime("%Y-%m-%d")

        chokepoints_out: list[dict[str, Any]] = []
        retained_daily: list[dict[str, Any]] = []

        for meta in meta_rows:
            pid = meta["portid"]
            port_daily = by_port.get(pid, [])
            disruption = compute_chokepoint_disruption(
                port_daily, baseline_start=baseline_start, baseline_end=baseline_end
            )
            chokepoints_out.append({
                "portid": pid,
                "portname": meta["portname"],
                "lat": meta["lat"],
                "lon": meta["lon"],
                "annual_vessel_count_total": meta.get("vessel_count_total"),
                "industry_top1": meta.get("industry_top1"),
                "industry_top2": meta.get("industry_top2"),
                "industry_top3": meta.get("industry_top3"),
                "disruption": disruption,
            })

            for row in port_daily:
                if cutoff_str is None or row["date"] >= cutoff_str:
                    retained_daily.append({
                        "portid": pid,
                        "date": row["date"],
                        "n_total": row.get("n_total"),
                        "n_tanker": row.get("n_tanker"),
                        "n_container": row.get("n_container"),
                        "n_dry_bulk": row.get("n_dry_bulk"),
                        "n_cargo": row.get("n_cargo"),
                        "capacity": row.get("capacity"),
                    })

        return {
            "source": "IMF PortWatch (ArcGIS FeatureServer)",
            "metadata_retrieved_at": meta_retrieved,
            "daily_retrieved_at": daily_retrieved,
            "latest_observation_date": max_date_str,
            "retained_daily_from": cutoff_str,
            "baseline_period": {"start": baseline_start, "end": baseline_end},
            "chokepoints": chokepoints_out,
            "daily_rows": retained_daily,
        }
