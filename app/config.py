from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Auth / AAA
    auth_enabled: bool = True
    aaa_api_url: str = "http://localhost:8080"
    jwt_audience: str = "onexsec-services"
    jwt_issuer: str = "onexsec-aaa"

    # App
    velociraptor_api_port: int = 8001
    velociraptor_api_host: str = "0.0.0.0"
    log_format: str = "line"

    # API Keys (existing env vars)
    anthropic_api_key: str = ""
    openrouter_api_key: str = ""
    malwarebazaar_api_key: str = ""
    virustotal_api_key: str = ""

    # MCP / Supergateway
    mcp_sse_endpoint: str = "http://localhost:8800/sse"
    mcp_message_endpoint: str = "http://localhost:8800/message"

    # Velociraptor
    velociraptor_gui_url: str = ""
    velociraptor_api_config_path: str = "/app/api.config.yaml"

    # PostgreSQL
    postgresql_host: str = "localhost"
    postgresql_port: int = 5432
    postgresql_username: str = "onexsec"
    postgresql_password: str = "onexsec"
    postgresql_dbname: str = "onexsec_dfir"

    # Feature Flags
    enable_yara_glob_scan: bool = False
    enable_ai_analysis: bool = False

    # Local Authentication (login + user management)
    # NOTE: This is a SEPARATE auth system from the legacy AAA (auth_enabled).
    # It only gates access to the frontend; existing API endpoints are unaffected.
    local_auth_secret_key: str = "CHANGE-ME-IN-PRODUCTION-please-set-LOCAL_AUTH_SECRET_KEY-env"
    local_auth_algorithm: str = "HS256"
    local_auth_token_expire_minutes: int = 60 * 24  # 24 hours
    initial_admin_username: str = "admin"
    initial_admin_password: str = "Admin@1234"  # meets complexity: upper+lower+digit+special, 10 chars
    initial_admin_email: str = "admin@local"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


settings = Settings()
