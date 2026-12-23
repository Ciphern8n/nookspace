from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(BACKEND_DIR / ".env"), str(PROJECT_ROOT / ".env.development.local")),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "NookSpace API"
    environment: str = "development"
    database_url: str
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    frontend_base_url: str = "http://localhost:5173"

    resend_api_key: str = ""
    email_from: str = ""
    university_verification_token_ttl_minutes: int = 30
    university_verification_cooldown_seconds: int = 60

    manager_email: str = ""
    manager_password: str = ""
    manager_full_name: str = "NookSpace Manager"

    holiday_provider_url: str = "https://date.nager.at/api/v3"
    holiday_provider_timeout_seconds: float = 2.5
    holiday_cache_ttl_seconds: int = 86400

    @field_validator("jwt_secret")
    @classmethod
    def validate_jwt_secret(cls, value: str) -> str:
        if len(value) < 32:
            raise ValueError("JWT_SECRET must contain at least 32 characters")
        return value

    @field_validator("access_token_expire_minutes")
    @classmethod
    def validate_token_expiry(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("ACCESS_TOKEN_EXPIRE_MINUTES must be positive")
        return value

    @field_validator("university_verification_token_ttl_minutes")
    @classmethod
    def validate_verification_ttl(cls, value: int) -> int:
        if not 5 <= value <= 1440:
            raise ValueError("UNIVERSITY_VERIFICATION_TOKEN_TTL_MINUTES must be between 5 and 1440")
        return value

    @field_validator("university_verification_cooldown_seconds")
    @classmethod
    def validate_verification_cooldown(cls, value: int) -> int:
        if not 1 <= value <= 3600:
            raise ValueError("UNIVERSITY_VERIFICATION_COOLDOWN_SECONDS must be between 1 and 3600")
        return value

    @property
    def sqlalchemy_database_url(self) -> str:
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            url = "postgresql://" + url.removeprefix("postgres://")
        if url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url.removeprefix("postgresql://")
        return url

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip().rstrip("/") for origin in self.cors_origins.split(",") if origin.strip()
        ]

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() in {"production", "prod"}


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
