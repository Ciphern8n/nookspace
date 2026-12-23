from __future__ import annotations

import math
import time
from collections import deque
from threading import Lock

from fastapi import Request


class SlidingWindowRateLimiter:
    """Thread-safe in-process sliding-window limiter for authentication attempts.

    State is per process, so each API worker enforces its own counters. That is
    sufficient for the single-worker deployment described in the README; a
    shared store (for example Redis) would be required across multiple workers.
    """

    def __init__(self) -> None:
        self._events: dict[str, deque[float]] = {}
        self._lock = Lock()

    def _prune(self, bucket: deque[float], now: float, window_seconds: int) -> None:
        cutoff = now - window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

    def retry_after(self, key: str, *, limit: int, window_seconds: int) -> int | None:
        now = time.monotonic()
        with self._lock:
            bucket = self._events.get(key)
            if not bucket:
                return None
            self._prune(bucket, now, window_seconds)
            if len(bucket) < limit:
                return None
            return max(1, math.ceil(window_seconds - (now - bucket[0])))

    def record(self, key: str, *, window_seconds: int) -> None:
        now = time.monotonic()
        with self._lock:
            bucket = self._events.setdefault(key, deque())
            self._prune(bucket, now, window_seconds)
            bucket.append(now)
            if len(self._events) > 10_000:
                self._drop_stale(now, window_seconds)

    def reset(self, key: str) -> None:
        with self._lock:
            self._events.pop(key, None)

    def reset_all(self) -> None:
        with self._lock:
            self._events.clear()

    def _drop_stale(self, now: float, window_seconds: int) -> None:
        cutoff = now - window_seconds
        stale_keys = [
            key for key, bucket in self._events.items() if not bucket or bucket[-1] <= cutoff
        ]
        for key in stale_keys:
            self._events.pop(key, None)


auth_rate_limiter = SlidingWindowRateLimiter()


def client_ip(request: Request) -> str:
    host = request.client.host if request.client is not None else ""
    return host or "unknown"
