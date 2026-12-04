from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # App
    debug: bool = False
    cors_origins: list[str] = [
        "http://localhost:5173",
        "https://open-cis-web-staging.up.railway.app",
    ]

    # Database (Prisma)
    database_url: str = "postgresql://cis:cis@localhost:5432/cis"

    # OIDC
    oidc_issuer: str = "http://localhost:5556/dex"
    oidc_client_id: str = "open-cis-web"
    # Server-to-server overrides — used on Railway where the public URL isn't
    # reachable from within the private network. Each defaults to the endpoint
    # derived from oidc_issuer if not set.
    oidc_token_url: str | None = None
    oidc_jwks_url: str | None = None

    # EHRBase (oehrpy client configuration)
    ehrbase_url: str = "http://localhost:8080/ehrbase"
    ehrbase_user: str | None = None
    ehrbase_password: str | None = None
    ehrbase_timeout: float = 30.0
    ehrbase_verify_ssl: bool = True

    # FHIR Terminology Server (PRD-0012)
    terminology_server_url: str = "https://tx.fhir.ch/r4"
    terminology_enabled: bool = True
    terminology_cache_ttl_seconds: int = 3600
    terminology_timeout_seconds: float = 5.0

    # Demo reset (PRD-0013) — must be explicitly enabled; never set in production
    demo_reset_enabled: bool = False

    class Config:
        env_file = ".env"
        extra = "ignore"  # Ignore extra env vars not in Settings


settings = Settings()
