"""Agent-only runtime switches (read from backend/.env, separate from the shared app.config)."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class AgentSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    offline: bool = False  # OFFLINE=true → never call the LLM, replay demo cache for showcase prompts
    # AGENT_CACHE_MODE: fallback (replay only if the LLM fails) | prefer (replay showcase prompts always) | off
    agent_cache_mode: str = "fallback"
    agent_rate_per_min: int = 20
    agent_replay_speed: float = 1.0


agent_settings = AgentSettings()
