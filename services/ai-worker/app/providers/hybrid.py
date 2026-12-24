from __future__ import annotations

import logging

from ..config import settings
from .base import RawSynthesisOutput, SynthesisRequest, TTSProvider
from .edge_tts_provider import EdgeTTSProvider
from .external_api import ExternalApiProvider
from .gtts_provider import GTTSProvider
from .local_fallback import LocalFallbackProvider
from .xtts_clone import XTTSCloneProvider

logger = logging.getLogger(__name__)


class HybridTTSProvider(TTSProvider):
    """Hybrid Adapter: selects zero-shot XTTS-v2 cloning, external API, Edge TTS, gTTS, or local CPU fallback."""

    name = "hybrid"

    def __init__(self) -> None:
        self.xtts = XTTSCloneProvider()
        self.external = ExternalApiProvider()
        self.edge = EdgeTTSProvider()
        self.gtts = GTTSProvider()
        self.local = LocalFallbackProvider()

    async def synthesize(self, req: SynthesisRequest) -> RawSynthesisOutput:
        mode = settings.tts_provider.lower().strip()

        if mode == "xtts_v2":
            return await self.xtts.synthesize(req)
        if mode == "external_api":
            return await self.external.synthesize(req)
        if mode == "edge_tts":
            return await self.edge.synthesize(req)
        if mode == "gtts":
            return await self.gtts.synthesize(req)
        if mode in {"local_sapi", "offline_synth"}:
            return await self.local.synthesize(req)

        # Default hybrid cascade:
        # 1) Real zero-shot voice cloning when a custom voice reference WAV is provided
        if req.sample_audio_bytes:
            try:
                return await self.xtts.synthesize(req)
            except Exception as exc:
                logger.warning("XTTS-v2 voice cloning failed, falling back to base neural voice: %s", exc)

        # 2) External API if credentials are configured
        if settings.external_tts_base_url and settings.external_tts_api_key:
            try:
                return await self.external.synthesize(req)
            except Exception as exc:
                logger.warning("External TTS failed, falling back: %s", exc)

        # 3) Neural Edge TTS (free, great EN & HI voices when online)
        try:
            return await self.edge.synthesize(req)
        except Exception as exc:
            logger.warning("Edge TTS unavailable, trying gTTS fallback: %s", exc)

        # 4) gTTS fallback (supports Hindi & English online without Edge WebSocket)
        try:
            return await self.gtts.synthesize(req)
        except Exception as exc:
            logger.warning("gTTS unavailable, falling back to local CPU synthesizer: %s", exc)

        # 5) Local offline Windows SAPI / deterministic WAV synth
        return await self.local.synthesize(req)
