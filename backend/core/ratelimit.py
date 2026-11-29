"""Tiny failure counter for login throttling: Redis when available, in-process memory otherwise."""
import logging
import threading
import time

import redis

from core.config import get_settings
from core.redis_client import fast_redis

log = logging.getLogger(__name__)


class RateLimiter:
    def __init__(self, redis_url: str | None):
        self._redis_url = redis_url
        self._client: redis.Redis | None = None
        self._mem: dict[str, tuple[int, float]] = {}
        self._lock = threading.Lock()
        self._redis_down_until = 0.0  # circuit breaker: after a Redis failure use memory for a while

    def _trip(self) -> None:
        self._redis_down_until = time.monotonic() + 30.0

    def _r(self) -> redis.Redis | None:
        if not self._redis_url or time.monotonic() < self._redis_down_until:
            return None
        if self._client is None:
            self._client = fast_redis(self._redis_url)
        return self._client

    def count(self, key: str) -> int:
        try:
            r = self._r()
            if r is not None:
                return int(r.get(key) or 0)
        except redis.RedisError:
            log.warning("rate limiter: redis unavailable, using memory for 30 s")
            self._trip()
        with self._lock:
            n, exp = self._mem.get(key, (0, 0.0))
            return n if exp > time.monotonic() else 0

    def hit(self, key: str, window_sec: int) -> int:
        try:
            r = self._r()
            if r is not None:
                pipe = r.pipeline()
                pipe.incr(key)
                pipe.expire(key, window_sec, nx=True)
                return int(pipe.execute()[0])
        except redis.RedisError:
            log.warning("rate limiter: redis unavailable, using memory for 30 s")
            self._trip()
        with self._lock:
            n, exp = self._mem.get(key, (0, 0.0))
            if exp <= time.monotonic():
                n, exp = 0, time.monotonic() + window_sec
            self._mem[key] = (n + 1, exp)
            return n + 1

    def reset(self, key: str) -> None:
        try:
            r = self._r()
            if r is not None:
                r.delete(key)
        except redis.RedisError:
            self._trip()
        with self._lock:
            self._mem.pop(key, None)


_limiter: RateLimiter | None = None


def get_login_limiter() -> RateLimiter:
    global _limiter
    if _limiter is None:
        _limiter = RateLimiter(get_settings().redis_url)
    return _limiter
