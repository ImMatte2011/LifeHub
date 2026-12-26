import json
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str
    database_url_sync: str
    secret_key: str
    instance_config_path: str = "config/instance.yaml"
    # Durata sessione in ore (default 30 giorni)
    session_expire_hours: int = 720
    admin_username: str = "admin"
    admin_password: str
    debug: bool = False
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]
    file_storage_path: str = "data/files"
    ollama_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.2"
    headphones_url: str = "http://localhost:5174"

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value):
        if isinstance(value, str):
            value = value.strip()
            if value.startswith("["):
                try:
                    return json.loads(value)
                except json.JSONDecodeError:
                    pass
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value


settings = Settings()
