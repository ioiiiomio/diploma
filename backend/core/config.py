"""Application settings, read from environment variables (see .env.example)."""
from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # infrastructure
    database_url: str = "postgresql+psycopg://summyai:summyai@localhost:5432/summyai"
    redis_url: str = "redis://localhost:6379/0"
    s3_endpoint: str = "http://localhost:9000"
    # Endpoint the *browser* uses for presigned URLs (inside docker `s3_endpoint` is http://minio:9000).
    s3_public_endpoint: str = ""
    s3_bucket: str = "summyai"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin"
    s3_region: str = "us-east-1"
    presign_expires_sec: int = 3600

    # upload limits
    max_upload_mb: int = 500
    max_audio_minutes: int = 120

    # pipeline
    pipeline_impl: str = "mock"
    mock_fail_stage: str = ""
    mock_stage_seconds: float = 3.0

    # web
    cors_origins: str = "http://localhost:5173"
    log_level: str = "INFO"

    # auth
    jwt_secret: str = "change-me-in-production"
    jwt_expire_minutes: int = 60 * 24 * 7
    cookie_name: str = "access_token"
    cookie_secure: bool = False
    login_rate_limit_attempts: int = 5
    login_rate_limit_window_sec: int = 900

    # bootstrap / seed
    admin_email: str = "admin@summyai.kz"
    admin_password: str = "ChangeMe123!"
    admin_name: str = "Admin"
    seed_on_start: bool = False

    # worker
    progress_write_interval_sec: float = Field(default=1.0, description="throttle for progress writes")
    job_heartbeat_sec: float = Field(default=15.0, description="how often a running job proves that its worker is alive")
    job_stale_sec: int = Field(default=120, description="a running job without a heartbeat for this long is failed (retryable)")

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def presign_endpoint(self) -> str:
        return self.s3_public_endpoint or self.s3_endpoint


@lru_cache
def get_settings() -> Settings:
    return Settings()
