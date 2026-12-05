from typing import Any, Optional

from config import (
    BACKOFF_BASE_SEC,
    CACHE_DIR,
    GDP_YEAR_RANGE,
    MAX_RETRIES,
    NON_WB_PARTNER_COORDS,
    REQUEST_TIMEOUT_SEC,
    WORLDBANK_BASE_URL,
    WORLDBANK_MIN_INTERVAL_SEC,
)
from http_cache import RateLimiter, cached_get_json


class WorldBankClient:
    def __init__(self, refresh: bool = False) -> None:
        self.refresh = refresh
        self.rate_limiter = RateLimiter(WORLDBANK_MIN_INTERVAL_SEC)

    def fetch_gdp_series(
        self,
        iso3_codes: list[str],
        year_range: str = GDP_YEAR_RANGE,
    ) -> tuple[dict[tuple[str, str], float], str]:
        """
        Fetch World Bank NY.GDP.MKTP.CD (GDP in current USD) across year_range for all
        requested ISO3 countries, keyed by (iso3, year_str). Never uses mrnev=1 fallback.
        """
        joined = ";".join(sorted({c.upper() for c in iso3_codes if c}))
        url = f"{WORLDBANK_BASE_URL}/country/{joined}/indicator/NY.GDP.MKTP.CD"
        params = {
            "format": "json",
            "date": year_range,
            "per_page": 1000,
        }
        payload, _, retrieved_at = cached_get_json(
            url=url,
            cache_dir=CACHE_DIR,
            namespace="worldbank_gdp",
            params=params,
            rate_limiter=self.rate_limiter,
            timeout_sec=REQUEST_TIMEOUT_SEC,
            max_retries=MAX_RETRIES,
            backoff_base_sec=BACKOFF_BASE_SEC,
            refresh=self.refresh,
        )

        if not isinstance(payload, list) or len(payload) < 2 or not isinstance(payload[1], list):
            raise RuntimeError(f"Unexpected World Bank GDP response shape: {str(payload)[:240]}")

        gdp_by_country_year: dict[tuple[str, str], float] = {}
        for row in payload[1]:
            iso3 = (row.get("countryiso3code") or "").strip().upper()
            year = str(row.get("date") or "").strip()
            val = row.get("value")
            if iso3 and year and val is not None:
                gdp_by_country_year[(iso3, year)] = float(val)

        return gdp_by_country_year, retrieved_at

    def fetch_country_coordinates(self) -> tuple[dict[str, dict[str, Any]], str]:
        """
        Fetch sovereign country/territory centroids from World Bank /v2/country,
        augmented with explicit documented NON_WB_PARTNER_COORDS (e.g. Taiwan / S19).
        """
        url = f"{WORLDBANK_BASE_URL}/country"
        params = {"format": "json", "per_page": 400}
        payload, _, retrieved_at = cached_get_json(
            url=url,
            cache_dir=CACHE_DIR,
            namespace="worldbank_countries",
            params=params,
            rate_limiter=self.rate_limiter,
            timeout_sec=REQUEST_TIMEOUT_SEC,
            max_retries=MAX_RETRIES,
            backoff_base_sec=BACKOFF_BASE_SEC,
            refresh=self.refresh,
        )

        if not isinstance(payload, list) or len(payload) < 2 or not isinstance(payload[1], list):
            raise RuntimeError(f"Unexpected World Bank country metadata shape: {str(payload)[:240]}")

        coords: dict[str, dict[str, Any]] = {}
        for row in payload[1]:
            iso3 = (row.get("id") or "").strip().upper()
            lat_raw = row.get("latitude")
            lon_raw = row.get("longitude")
            if not iso3 or not lat_raw or not lon_raw:
                continue
            coords[iso3] = {
                "iso3": iso3,
                "name": (row.get("name") or iso3).strip(),
                "lat": float(lat_raw),
                "lon": float(lon_raw),
                "coord_source": "World Bank /v2/country",
            }

        for iso3, meta in NON_WB_PARTNER_COORDS.items():
            if iso3 not in coords:
                coords[iso3] = {
                    "iso3": iso3,
                    "name": meta["name"],
                    "lat": float(meta["lat"]),
                    "lon": float(meta["lon"]),
                    "coord_source": "Explicit non-WB territory table",
                }

        return coords, retrieved_at
