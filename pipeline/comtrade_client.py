import logging
import os
from typing import Any, Optional

from dotenv import dotenv_values

from config import (
    AGGREGATE_PARTNER_CODES,
    BACKOFF_BASE_SEC,
    CACHE_DIR,
    COMTRADE_AUTH_URL,
    COMTRADE_DAILY_LIMIT,
    COMTRADE_MAX_RECORDS,
    COMTRADE_MIN_INTERVAL_SEC,
    COMTRADE_PARTNER_AREAS_URL,
    COMTRADE_REPORTERS_URL,
    ENV_FILE,
    MAX_RETRIES,
    REQUEST_TIMEOUT_SEC,
)
from http_cache import DailyQuotaTracker, RateLimiter, cached_get_json

logger = logging.getLogger(__name__)


def load_comtrade_api_key() -> str:
    """
    Load COMTRADE_API_KEY from pipeline/.env (or process env) without ever
    printing, logging, or exposing its value.
    """
    env_map = dotenv_values(ENV_FILE) if ENV_FILE.exists() else {}
    key = (env_map.get("COMTRADE_API_KEY") or os.environ.get("COMTRADE_API_KEY") or "").strip()
    if not key:
        raise RuntimeError(
            f"Missing COMTRADE_API_KEY. Create {ENV_FILE} with COMTRADE_API_KEY=<your_key> "
            "before running authenticated UN Comtrade requests."
        )
    return key


class ComtradeClient:
    def __init__(self, api_key: Optional[str] = None, refresh: bool = False) -> None:
        self.api_key = api_key
        self.refresh = refresh
        self.rate_limiter = RateLimiter(COMTRADE_MIN_INTERVAL_SEC)
        self.quota_tracker = DailyQuotaTracker(
            CACHE_DIR / "comtrade_quota.json", COMTRADE_DAILY_LIMIT
        )

    def _require_key(self) -> str:
        if not self.api_key:
            self.api_key = load_comtrade_api_key()
        return self.api_key

    def fetch_partner_areas(self) -> tuple[dict[int, dict[str, Any]], set[int], str]:
        """Fetch and cache UN Comtrade partnerAreas.json reference metadata."""
        payload, _, retrieved_at = cached_get_json(
            url=COMTRADE_PARTNER_AREAS_URL,
            cache_dir=CACHE_DIR,
            namespace="comtrade_ref_partners",
            rate_limiter=self.rate_limiter,
            timeout_sec=REQUEST_TIMEOUT_SEC,
            max_retries=MAX_RETRIES,
            backoff_base_sec=BACKOFF_BASE_SEC,
            refresh=self.refresh,
        )
        partners: dict[int, dict[str, Any]] = {}
        dynamic_aggregates: set[int] = set(AGGREGATE_PARTNER_CODES)

        for item in payload.get("results", []):
            code = int(item["id"])
            iso3 = (item.get("PartnerCodeIsoAlpha3") or "").strip()
            name = (item.get("PartnerDesc") or item.get("text") or str(code)).strip()
            is_group = bool(item.get("isGroup"))
            if is_group or iso3.startswith("_"):
                dynamic_aggregates.add(code)
            partners[code] = {
                "partner_code": code,
                "iso3": iso3 or f"P{code}",
                "name": name,
                "is_group": is_group,
            }
        return partners, dynamic_aggregates, retrieved_at

    def fetch_reporters_reference(self) -> tuple[dict[int, dict[str, Any]], str]:
        """Fetch and cache UN Comtrade Reporters.json reference metadata."""
        payload, _, retrieved_at = cached_get_json(
            url=COMTRADE_REPORTERS_URL,
            cache_dir=CACHE_DIR,
            namespace="comtrade_ref_reporters",
            rate_limiter=self.rate_limiter,
            timeout_sec=REQUEST_TIMEOUT_SEC,
            max_retries=MAX_RETRIES,
            backoff_base_sec=BACKOFF_BASE_SEC,
            refresh=self.refresh,
        )
        reporters: dict[int, dict[str, Any]] = {}
        for item in payload.get("results", []):
            code = int(item["id"])
            reporters[code] = {
                "reporter_code": code,
                "iso3": (item.get("reporterCodeIsoAlpha3") or "").strip(),
                "name": (item.get("reporterDesc") or item.get("text") or str(code)).strip(),
                "expired": item.get("entryExpiredDate"),
            }
        return reporters, retrieved_at

    def fetch_annual_imports(
        self,
        reporter_code: str,
        cmd_code: str,
        periods: list[str],
    ) -> dict[str, Any]:
        """
        Fetch authenticated annual HS import rows for a reporter + commodity across periods.
        Detects response truncation via payload['count'] vs len(payload['data']) and
        maxRecords. If a multi-period call is truncated, splits into single-year calls.
        """
        key = self._require_key()
        period_str = ",".join(periods)
        params = {
            "reporterCode": str(reporter_code),
            "period": period_str,
            "cmdCode": str(cmd_code),
            "flowCode": "M",
            "maxRecords": COMTRADE_MAX_RECORDS,
            "includeDesc": "true",
        }
        headers = {"Ocp-Apim-Subscription-Key": key}

        payload, from_cache, retrieved_at = cached_get_json(
            url=COMTRADE_AUTH_URL,
            cache_dir=CACHE_DIR,
            namespace="comtrade_imports",
            params=params,
            headers=headers,
            rate_limiter=self.rate_limiter,
            quota_tracker=self.quota_tracker,
            timeout_sec=REQUEST_TIMEOUT_SEC,
            max_retries=MAX_RETRIES,
            backoff_base_sec=BACKOFF_BASE_SEC,
            refresh=self.refresh,
            cache_key_suffix=f"r{reporter_code}_c{cmd_code}",
        )

        rows = payload.get("data") or []
        reported_count = payload.get("count")
        is_truncated = (
            (reported_count is not None and int(reported_count) > len(rows))
            or len(rows) >= COMTRADE_MAX_RECORDS
        )

        if is_truncated and len(periods) > 1:
            logger.warning(
                "Truncated response for reporter=%s cmd=%s periods=%s (count=%s, rows=%d); splitting by year.",
                reporter_code,
                cmd_code,
                period_str,
                reported_count,
                len(rows),
            )
            combined_rows: list[dict[str, Any]] = []
            latest_retrieved = retrieved_at
            for single_period in periods:
                sub = self.fetch_annual_imports(reporter_code, cmd_code, [single_period])
                combined_rows.extend(sub["rows"])
                latest_retrieved = sub["retrieved_at"]
            return {
                "rows": combined_rows,
                "count": len(combined_rows),
                "truncated": False,
                "from_cache": False,
                "retrieved_at": latest_retrieved,
            }

        if is_truncated:
            raise RuntimeError(
                f"Comtrade response truncated for reporter={reporter_code}, cmd={cmd_code}, "
                f"period={period_str}: count={reported_count}, returned={len(rows)}"
            )

        return {
            "rows": rows,
            "count": reported_count if reported_count is not None else len(rows),
            "truncated": False,
            "from_cache": from_cache,
            "retrieved_at": retrieved_at,
        }
