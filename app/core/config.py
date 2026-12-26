from __future__ import annotations

import json
from functools import lru_cache
from typing import List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict
from typing_extensions import Annotated


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    APP_NAME: str = "SAAC API"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api/v1"

    # Database (PostgreSQL Async with asyncpg)
    DATABASE_URL: str = Field(
        default="postgresql+asyncpg://saac:saac@localhost:5432/saac_db",
        description="SQLAlchemy async connection string.",
    )
    DB_ECHO: bool = False
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20

    # Security / JWT
    SECRET_KEY: str = Field(
        default="change-me-in-production-use-a-long-random-secret-key-min-32-chars",
        description="Secret key for signing JWT tokens.",
    )
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 10080  # 7 días (ideal para campamentos sin señal)

    # Webhooks
    GOOGLE_FORMS_WEBHOOK_SECRET: str = Field(
        default="",
        description="Optional shared secret validated against X-Webhook-Secret header.",
    )

    # Integración Ecosistema SAMI <-> SAAC
    SAMI_API_URL: str = Field(
        default="http://localhost:3001",
        description="Base URL of SAMI API for ecosystem integration.",
    )
    ECOSISTEMA_API_KEY: str = Field(
        default="",
        description="Shared S2S secret validated against X-Ecosistema-Key header.",
    )

    # Google OAuth 2.0 Sign-In
    GOOGLE_CLIENT_ID: str = Field(
        default="",
        description="Google OAuth 2.0 Web Client ID used to validate Google ID Tokens.",
    )

    # Email Delivery (Verification Codes): Brevo HTTPS API (recommended for Render Free) or SMTP
    BREVO_API_KEY: str = Field(
        default="",
        description="Brevo transactional email API key (HTTPS, port 443 — works on Render Free).",
    )
    SMTP_HOST: str = Field(default="", description="SMTP server hostname (e.g. smtp.gmail.com).")
    SMTP_PORT: int = Field(default=587, description="SMTP server port.")
    SMTP_USER: str = Field(default="", description="SMTP username / email.")
    SMTP_PASSWORD: str = Field(default="", description="SMTP password / App Password.")
    SMTP_FROM_EMAIL: str = Field(default="", description="Verified sender email address.")
    SMTP_FROM_NAME: str = Field(default="SAAC Campamentos", description="Sender display name.")
    SMTP_USE_TLS: bool = Field(default=True, description="Enable STARTTLS.")

    # CORS
    CORS_ORIGINS: Annotated[List[str], NoDecode] = Field(
        default_factory=lambda: [
            "*",
            "http://localhost:3000",
            "http://localhost:5173",
        ]
    )

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> object:
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return ["*"]
            if raw.startswith("["):
                return json.loads(raw)
            return [origin.strip() for origin in raw.split(",") if origin.strip()]
        return value


@lru_cache()
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()


settings = get_settings()
