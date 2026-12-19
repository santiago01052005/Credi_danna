from functools import lru_cache

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_JWT_SECRET = "dev-only-change-this-secret"


class Settings(BaseSettings):
    app_name: str = "Danna Cartera"
    environment: str = "development"
    database_url: str = "sqlite:///./data/danna.db"
    jwt_secret: str = DEFAULT_JWT_SECRET
    staff_token_minutes: int = 720
    portal_token_minutes: int = 10080
    activation_hours: int = 72
    cors_origins: str = "http://localhost:3000"
    auto_create_tables: bool = True

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_database_url(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        if value.startswith("postgres://"):
            return "postgresql+psycopg://" + value[len("postgres://") :]
        if value.startswith("postgresql://"):
            return "postgresql+psycopg://" + value[len("postgresql://") :]
        return value

    @model_validator(mode="after")
    def require_strong_secret_in_production(self) -> "Settings":
        if self.environment.strip().lower() in {"production", "prod"}:
            if self.jwt_secret == DEFAULT_JWT_SECRET or len(self.jwt_secret) < 32:
                raise ValueError(
                    "JWT_SECRET debe ser una clave aleatoria de al menos 32 caracteres cuando ENVIRONMENT=production."
                )
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
