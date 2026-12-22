from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = f"sqlite+aiosqlite:///{(PROJECT_ROOT / 'twiggy_genie.db').as_posix()}"
    jwt_secret: str = "twiggy-genie-dev-secret-change-in-prod"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 1440

    # LLM settings: "gemini_api" (AI Studio API key) or "vertex_ai" (GCP Service Account)
    llm_provider: str = "gemini_api"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gcp_project_id: str = ""
    gcp_location: str = "us-central1"
    google_application_credentials_json: str = ""

    # Runtime & guardrails
    cors_origins: str = "*"
    order_sim_step_seconds: int = 15
    eval_rate_limit_per_minute: int = 600
    enable_rate_limit: bool = True
    dataset_dir: str = str(PROJECT_ROOT / "dataset")

    @property
    def dataset_path(self) -> Path:
        p = Path(self.dataset_dir)
        return p if p.is_absolute() else (PROJECT_ROOT / p)


@lru_cache
def get_settings() -> Settings:
    return Settings()
