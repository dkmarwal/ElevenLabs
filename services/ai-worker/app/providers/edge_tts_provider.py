from __future__ import annotations

import asyncio

import edge_tts

from ..text_chunker import split_text_for_tts
from .base import RawSynthesisOutput, SynthesisRequest, TTSProvider

# Mapping from catalog voice IDs / provider hints to Edge Neural voice + optional (pitch_hz, rate_pct)
EDGE_VOICE_MAP = {
    "aria-en": ("en-US-AriaNeural", 0, 0),
    "andrew-en": ("en-US-AndrewMultilingualNeural", 0, 0),
    "roger-en": ("en-US-RogerNeural", 0, 0),
    "ava-en": ("en-US-AvaMultilingualNeural", 0, 0),
    "brian-en": ("en-US-BrianMultilingualNeural", 0, 0),
    "emma-en": ("en-US-EmmaMultilingualNeural", 0, 0),
    "christopher-en": ("en-US-ChristopherNeural", 0, 0),
    "jenny-en": ("en-US-JennyNeural", 0, 0),
    "ryan-uk": ("en-GB-RyanNeural", 0, 0),
    "sonia-uk": ("en-GB-SoniaNeural", 0, 0),
    "natasha-au": ("en-AU-NatashaNeural", 0, 0),
    "liam-ca": ("en-CA-LiamNeural", 0, 0),
    "neerja-in": ("en-IN-NeerjaExpressiveNeural", 0, 0),
    "neerja-edu-in": ("en-IN-NeerjaNeural", -2, 0),
    "prabhat-in": ("en-IN-PrabhatNeural", 0, 0),
    "aarav-in": ("en-IN-PrabhatNeural", 4, 8),
    "swara-hi": ("hi-IN-SwaraNeural", 0, 0),
    "madhur-hi": ("hi-IN-MadhurNeural", 0, 0),
    "viraj-hi": ("hi-IN-MadhurNeural", -6, 7),
    "raju-hi": ("hi-IN-MadhurNeural", 5, -3),
    "raqib-hi": ("hi-IN-MadhurNeural", -12, -4),
    "anant-hi": ("en-US-AndrewMultilingualNeural", -3, 0),
    "kavya-hi": ("hi-IN-SwaraNeural", 6, 6),
    "meera-hi": ("en-US-AvaMultilingualNeural", 2, 0),
    "bunty-hi": ("en-US-BrianMultilingualNeural", 4, 6),
    "shivank-hi": ("en-AU-WilliamMultilingualNeural", -2, 3),
}


class EdgeTTSProvider(TTSProvider):
    """Neural TTS via edge-tts with parallel sentence chunking and tuned character profiles."""

    name = "edge_tts"

    def _pick_voice_profile(self, req: SynthesisRequest) -> tuple[str, int, int]:
        if req.provider_voice in EDGE_VOICE_MAP:
            return EDGE_VOICE_MAP[req.provider_voice]
        if "|" in req.provider_voice:
            parts = req.provider_voice.split("|")
            voice_name = parts[0]
            base_pitch = int(parts[1].replace("Hz", "")) if len(parts) > 1 else 0
            base_rate = int(parts[2].replace("%", "")) if len(parts) > 2 else 0
            return (voice_name, base_pitch, base_rate)
        if req.provider_voice.endswith("Neural"):
            return (req.provider_voice, 0, 0)
        if req.language.lower().startswith("hi"):
            return ("hi-IN-MadhurNeural" if req.gender == "male" else "hi-IN-SwaraNeural", 0, 0)
        if req.language.lower() == "en-in":
            return ("en-IN-PrabhatNeural" if req.gender == "male" else "en-IN-NeerjaExpressiveNeural", 0, 0)
        return ("en-US-AndrewMultilingualNeural" if req.gender == "male" else "en-US-AriaNeural", 0, 0)

    def _emotion_pitch_hz(self, emotion: str) -> int:
        mapping = {
            "excited": 8,
            "cheerful": 5,
            "calm": -4,
            "serious": -6,
            "warm": 2,
            "deep": -10,
            "emotional": -4,
            "deep_emotional": -10,
            "inspirational": 2,
        }
        return mapping.get(emotion.lower(), 0)

    def _emotion_rate_pct(self, emotion: str) -> int:
        mapping = {
            "excited": 5,
            "cheerful": 3,
            "calm": -4,
            "serious": -2,
            "deep": -5,
            "emotional": -6,
            "deep_emotional": -8,
            "inspirational": -3,
        }
        return mapping.get(emotion.lower(), 0)

    async def _synthesize_chunk(
        self,
        text: str,
        voice: str,
        rate_str: str,
        pitch_str: str,
        sem: asyncio.Semaphore,
    ) -> bytes:
        async with sem:
            communicate = edge_tts.Communicate(
                text=text,
                voice=voice,
                rate=rate_str,
                pitch=pitch_str,
            )
            chunks = bytearray()
            async for chunk in communicate.stream():
                if chunk["type"] == "audio":
                    chunks.extend(chunk["data"])
            if not chunks:
                raise RuntimeError("edge_tts returned empty audio stream for chunk")
            return bytes(chunks)

    async def synthesize(self, req: SynthesisRequest) -> RawSynthesisOutput:
        voice, base_pitch, base_rate = self._pick_voice_profile(req)
        rate_pct = (
            int(round((max(0.5, min(2.0, req.speed)) - 1.0) * 100))
            + base_rate
            + self._emotion_rate_pct(req.emotion)
        )
        rate_pct = max(-50, min(100, rate_pct))
        rate_str = f"{rate_pct:+d}%"

        total_pitch = max(-30, min(30, base_pitch + self._emotion_pitch_hz(req.emotion)))
        pitch_str = f"{total_pitch:+d}Hz"

        text_chunks = split_text_for_tts(req.text, max_chars=700)
        sem = asyncio.Semaphore(6)
        audio_parts = await asyncio.gather(
            *[
                self._synthesize_chunk(part, voice, rate_str, pitch_str, sem)
                for part in text_chunks
            ]
        )

        combined = b"".join(audio_parts)
        if not combined:
            raise RuntimeError("edge_tts returned empty audio stream")

        return RawSynthesisOutput(
            audio_bytes=combined,
            audio_ext="mp3",
            provider_name=self.name,
        )
