import pytest
from pydantic import ValidationError

from app.config import DEFAULT_JWT_SECRET, Settings


def _settings(**overrides) -> Settings:
    values = {
        "_env_file": None,
        "environment": "production",
        "jwt_secret": "clave-aleatoria-de-produccion-0123456789abcdef",
        "database_url": "sqlite://",
    }
    values.update(overrides)
    return Settings(**values)


def test_production_rejects_default_or_short_jwt_secret():
    with pytest.raises(ValidationError):
        _settings(jwt_secret=DEFAULT_JWT_SECRET)
    with pytest.raises(ValidationError):
        _settings(jwt_secret="demasiado-corta")
    assert _settings(jwt_secret="a" * 32).jwt_secret == "a" * 32


def test_development_accepts_default_secret():
    assert _settings(environment="development", jwt_secret=DEFAULT_JWT_SECRET).jwt_secret == DEFAULT_JWT_SECRET


def test_postgres_urls_use_psycopg_and_keep_query():
    for prefix in ("postgres://", "postgresql://"):
        settings = _settings(
            database_url=f"{prefix}postgres.abc:clave@aws-0-us-east-1.pooler.supabase.com:5432/postgres?sslmode=require"
        )
        assert settings.database_url == (
            "postgresql+psycopg://postgres.abc:clave@aws-0-us-east-1.pooler.supabase.com:5432/postgres?sslmode=require"
        )
    already = _settings(database_url="postgresql+psycopg://u:p@localhost/db")
    assert already.database_url == "postgresql+psycopg://u:p@localhost/db"
