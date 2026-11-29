#!/bin/sh
# API entrypoint: migrate, optionally seed, then run the given command (uvicorn).
set -e
echo "[entrypoint] alembic upgrade head"
alembic upgrade head
if [ "${SEED_ON_START:-false}" = "true" ]; then
  echo "[entrypoint] seeding (admin, demo users, demo jobs)"
  # a failing seed (e.g. MinIO not up yet) must not take the API down: see /api/health and the logs
  python -m scripts.seed || echo "[entrypoint] WARNING: seed failed, continuing without it"
fi
exec "$@"
