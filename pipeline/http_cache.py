import hashlib
import json
import logging
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import requests

logger = logging.getLogger(__name__)


class RateLimiter:
    """Enforces a minimum delay between outbound HTTP calls per host/bucket."""

    def __init__(self, min_interval_sec: float = 0.25) -> None:
        self.min_interval_sec = max(0.0, min_interval_sec)
        self._last_call_ts = 0.0

    def wait(self) -> None:
        if self.min_interval_sec <= 0:
            return
        elapsed = time.monotonic() - self._last_call_ts
        remaining = self.min_interval_sec - elapsed
        if remaining > 0:
            time.sleep(remaining)
        self._last_call_ts = time.monotonic()


class DailyQuotaTracker:
    """Tracks daily API call counts on disk so resumable runs respect daily limits."""

    def __init__(self, quota_file: Path, daily_limit: int) -> None:
        self.quota_file = quota_file
        self.daily_limit = daily_limit

    def _today(self) -> str:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")

    def _load(self) -> dict[str, int]:
        if not self.quota_file.exists():
            return {}
        try:
            data = json.loads(self.quota_file.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except (OSError, json.JSONDecodeError):
            return {}

    def get_used_today(self) -> int:
        return int(self._load().get(self._today(), 0))

    def can_consume(self, count: int = 1) -> bool:
        return self.get_used_today() + count <= self.daily_limit

    def record_call(self, count: int = 1) -> int:
        self.quota_file.parent.mkdir(parents=True, exist_ok=True)
        data = self._load()
        today = self._today()
        data[today] = int(data.get(today, 0)) + count
        tmp_path = self.quota_file.with_suffix(".tmp")
        tmp_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
        os.replace(tmp_path, self.quota_file)
        return data[today]


def make_cache_key(namespace: str, url: str, params: Optional[dict[str, Any]] = None) -> str:
    canonical = json.dumps({"url": url, "params": params or {}}, sort_keys=True)
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:24]
    return f"{namespace}_{digest}.json"


def cached_get_json(
    url: str,
    cache_dir: Path,
    namespace: str,
    params: Optional[dict[str, Any]] = None,
    headers: Optional[dict[str, str]] = None,
    rate_limiter: Optional[RateLimiter] = None,
    quota_tracker: Optional[DailyQuotaTracker] = None,
    timeout_sec: int = 30,
    max_retries: int = 4,
    backoff_base_sec: float = 2.0,
    refresh: bool = False,
    cache_key_suffix: str = "",
) -> tuple[Any, bool, str]:
    """
    Fetch JSON with local raw-response caching, rate limiting, retries with backoff,
    and optional daily quota enforcement.

    Returns: (payload, from_cache, retrieved_at_iso)
    Never logs request headers (so API keys are never exposed).
    """
    cache_dir.mkdir(parents=True, exist_ok=True)
    filename = make_cache_key(namespace, url, params)
    if cache_key_suffix:
        filename = f"{namespace}_{cache_key_suffix}_{filename.split('_', 1)[1]}"
    cache_path = cache_dir / filename

    if not refresh and cache_path.exists():
        try:
            wrapped = json.loads(cache_path.read_text(encoding="utf-8"))
            if isinstance(wrapped, dict) and "payload" in wrapped and "retrieved_at" in wrapped:
                return wrapped["payload"], True, str(wrapped["retrieved_at"])
        except (OSError, json.JSONDecodeError) as exc:
            logger.warning("Corrupt cache file %s (%s); refetching.", cache_path.name, exc)

    if quota_tracker and not quota_tracker.can_consume(1):
        used = quota_tracker.get_used_today()
        raise RuntimeError(
            f"Daily API quota limit reached ({used}/{quota_tracker.daily_limit} calls today)."
        )

    last_error: Optional[Exception] = None
    for attempt in range(max_retries + 1):
        if rate_limiter:
            rate_limiter.wait()
        try:
            if quota_tracker:
                quota_tracker.record_call(1)
            resp = requests.get(url, params=params, headers=headers, timeout=timeout_sec)
            if resp.status_code in (429, 500, 502, 503, 504):
                retry_after = resp.headers.get("Retry-After")
                delay = (
                    float(retry_after)
                    if retry_after and retry_after.replace(".", "", 1).isdigit()
                    else backoff_base_sec * (2 ** attempt)
                )
                last_error = RuntimeError(f"HTTP {resp.status_code}: {resp.text[:240]}")
                if attempt < max_retries:
                    logger.warning(
                        "Transient HTTP %s for %s (attempt %d/%d); retrying in %.1fs.",
                        resp.status_code,
                        namespace,
                        attempt + 1,
                        max_retries + 1,
                        delay,
                    )
                    time.sleep(delay)
                    continue
                raise last_error

            resp.raise_for_status()
            payload = resp.json()
            retrieved_at = datetime.now(timezone.utc).isoformat()
            wrapped = {
                "url": url,
                "params": params or {},
                "retrieved_at": retrieved_at,
                "payload": payload,
            }
            tmp_path = cache_path.with_suffix(".tmp")
            tmp_path.write_text(json.dumps(wrapped), encoding="utf-8")
            os.replace(tmp_path, cache_path)
            return payload, False, retrieved_at
        except (requests.RequestException, ValueError) as exc:
            last_error = exc
            if attempt < max_retries:
                delay = backoff_base_sec * (2 ** attempt)
                logger.warning(
                    "Request error for %s (attempt %d/%d): %s; retrying in %.1fs.",
                    namespace,
                    attempt + 1,
                    max_retries + 1,
                    exc,
                    delay,
                )
                time.sleep(delay)
                continue
            break

    raise RuntimeError(f"Failed after {max_retries + 1} attempts for {namespace}: {last_error}")
