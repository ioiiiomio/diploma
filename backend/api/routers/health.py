import logging

import redis
from fastapi import APIRouter, Response
from sqlalchemy import text

from api.schemas import HealthOut
from core.config import get_settings
from core.db import engine
from core.storage import get_storage

router = APIRouter(tags=["health"])
log = logging.getLogger(__name__)


@router.get("/health", response_model=HealthOut)
def health(response: Response):
    checks: dict[str, str] = {}
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        checks["db"] = "ok"
    except Exception as exc:
        log.warning("health: db failed: %s", exc)
        checks["db"] = "error"
    try:
        redis.Redis.from_url(get_settings().redis_url, socket_connect_timeout=1, socket_timeout=1).ping()
        checks["redis"] = "ok"
    except Exception as exc:
        log.warning("health: redis failed: %s", exc)
        checks["redis"] = "error"
    try:
        get_storage().ping()
        checks["minio"] = "ok"
    except Exception as exc:
        log.warning("health: minio failed: %s", exc)
        checks["minio"] = "error"
    ok = all(v == "ok" for v in checks.values())
    if not ok:
        response.status_code = 503
    return HealthOut(status="ok" if ok else "degraded", checks=checks)
