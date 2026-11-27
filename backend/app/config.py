"""Runtime settings. Secrets come only from environment variables (.env is git-ignored)."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql://qala:qala@localhost:5432/qala"
    # read-only role used by the AI agent's SQL tool (least privilege)
    database_url_readonly: str = "postgresql://qala_reader:qala_reader@localhost:5432/qala"
    openai_api_key: str = ""
    openai_model: str = "gpt-6-luna"
    # when true, network parsers are skipped and the committed snapshot is used
    offline: bool = False
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]


settings = Settings()
