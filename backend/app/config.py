"""Runtime settings. Secrets come only from environment variables (.env is git-ignored)."""
from urllib.parse import urlsplit, urlunsplit

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql://qala:qala@localhost:5432/qala"
    # read-only role used by the AI agent's SQL tool (least privilege).
    # Empty → derived from database_url with the qala_reader credentials.
    database_url_readonly: str = ""
    openai_api_key: str = ""
    openai_model: str = "gpt-6-luna"
    # when true, network parsers are skipped and the committed snapshot is used
    offline: bool = False
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    # protects POST /api/admin/bootstrap (one-time DB load on a fresh cloud database)
    admin_token: str = ""
    reader_password: str = "qala_reader"

    def model_post_init(self, _ctx) -> None:
        if not self.database_url_readonly:
            u = urlsplit(self.database_url)
            host = u.netloc.split("@")[-1]
            self.database_url_readonly = urlunsplit(u._replace(netloc=f"qala_reader:{self.reader_password}@{host}"))


settings = Settings()
