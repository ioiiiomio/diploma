"""Redis clients that fail fast: redis-py retries connection errors with back-off by default, which turns a Redis
outage into multi-second delays for login (rate limiter) and /api/health."""
import redis
from redis.backoff import NoBackoff
from redis.retry import Retry


def fast_redis(url: str, timeout: float = 0.5) -> redis.Redis:
    return redis.Redis.from_url(
        url, socket_connect_timeout=timeout, socket_timeout=timeout, retry=Retry(NoBackoff(), 0), retry_on_timeout=False
    )
