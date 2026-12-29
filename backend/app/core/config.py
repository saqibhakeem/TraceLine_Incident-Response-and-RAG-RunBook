from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    GROQ_API_KEY: str = ""
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""
    ALLOWED_ORIGINS: str = "http://localhost:5173,https://traceline-rose.vercel.app"
    GROQ_FAST_MODEL: str = "openai/gpt-oss-20b"
    GROQ_REASONING_MODEL: str = "openai/gpt-oss-120b"
    RATE_LIMIT_ENABLED: bool = True

    model_config = SettingsConfigDict(
        env_file=(".env", "backend/.env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def is_live_supabase(self) -> bool:
        url = self.SUPABASE_URL
        return bool(url) and not any(p in url for p in ("your-project-ref", "placeholder", "example.supabase.co"))

    @property
    def has_jwt_secret(self) -> bool:
        return bool(self.SUPABASE_JWT_SECRET.strip()) and "your_supabase" not in self.SUPABASE_JWT_SECRET

    @property
    def cors_origins(self) -> List[str]:
        return [origin.strip() for origin in self.ALLOWED_ORIGINS.split(",") if origin.strip()]


settings = Settings()
