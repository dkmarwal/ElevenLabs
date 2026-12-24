from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass
class SynthesisRequest:
    text: str
    voice_id: str
    provider_voice: str
    language: str = "en"
    speed: float = 1.0
    stability: float = 0.5
    similarity: float = 0.75
    style: float = 0.2
    emotion: str = "neutral"
    gender: str = "neutral"
    sample_audio_bytes: bytes | None = None


@dataclass
class RawSynthesisOutput:
    audio_bytes: bytes
    audio_ext: str
    provider_name: str


class TTSProvider(ABC):
    name: str

    @abstractmethod
    async def synthesize(self, req: SynthesisRequest) -> RawSynthesisOutput:
        """Generate raw speech bytes (e.g., mp3 or wav) before FFmpeg normalization."""
