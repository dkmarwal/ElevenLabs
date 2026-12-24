from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    host: str = "127.0.0.1"
    port: int = 8001
    tts_provider: str = "hybrid"  # hybrid | external_api | edge_tts | local_sapi | offline_synth
    ai_worker_shared_secret: str = "dev_worker_secret"

    external_tts_base_url: str = ""
    external_tts_api_key: str = ""
    external_tts_model: str = "tts-1"

    redis_url: str = "redis://localhost:6379"
    storage_driver: str = "local"
    s3_endpoint: str = "http://localhost:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin"
    s3_bucket: str = "voxstudio-audio"
    local_storage_dir: str = str(Path(__file__).resolve().parents[3] / ".local-data" / "audio")

    ffmpeg_bin: str = "ffmpeg"
    ffprobe_bin: str = "ffprobe"


settings = Settings()
