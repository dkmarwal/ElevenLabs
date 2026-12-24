from __future__ import annotations

import httpx

from ..config import settings
from .base import RawSynthesisOutput, SynthesisRequest, TTSProvider


class ExternalApiProvider(TTSProvider):
    """OpenAI-compatible /v1/audio/speech adapter (works with OpenAI, Kokoro-FastAPI, etc.)."""

    name = "external_api"

    async def synthesize(self, req: SynthesisRequest) -> RawSynthesisOutput:
        if not settings.external_tts_base_url or not settings.external_tts_api_key:
            raise RuntimeError("EXTERNAL_TTS_BASE_URL and EXTERNAL_TTS_API_KEY are required for external_api provider.")

        base = settings.external_tts_base_url.rstrip("/")
        url = f"{base}/audio/speech" if base.endswith("/v1") else f"{base}/v1/audio/speech"

        payload = {
            "model": settings.external_tts_model,
            "input": req.text,
            "voice": req.provider_voice or "alloy",
            "response_format": "mp3",
            "speed": max(0.25, min(4.0, req.speed)),
        }
        headers = {
            "Authorization": f"Bearer {settings.external_tts_api_key}",
            "Content-Type": "application/json",
        }
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(url, json=payload, headers=headers)
            resp.raise_for_status()
            return RawSynthesisOutput(
                audio_bytes=resp.content,
                audio_ext="mp3",
                provider_name=self.name,
            )
