from __future__ import annotations

import asyncio
import io

from gtts import gTTS

from ..text_chunker import split_text_for_tts
from .base import RawSynthesisOutput, SynthesisRequest, TTSProvider


class GTTSProvider(TTSProvider):
    """Google Translate TTS fallback (supports Hindi 'hi' and English 'en' cleanly)."""

    name = "gtts"

    def _synthesize_chunk_sync(self, text: str, lang: str, tld: str, slow: bool) -> bytes:
        buf = io.BytesIO()
        tts = gTTS(text=text, lang=lang, tld=tld, slow=slow)
        tts.write_to_fp(buf)
        data = buf.getvalue()
        if not data:
            raise RuntimeError("gTTS returned empty audio")
        return data

    async def synthesize(self, req: SynthesisRequest) -> RawSynthesisOutput:
        lang = "hi" if req.language.lower().startswith("hi") else "en"
        tld = "co.in" if req.language.lower() in {"hi", "en-in"} else "com"
        slow = req.speed < 0.85

        parts = split_text_for_tts(req.text, max_chars=600)
        sem = asyncio.Semaphore(4)

        async def _run_part(part: str) -> bytes:
            async with sem:
                return await asyncio.to_thread(self._synthesize_chunk_sync, part, lang, tld, slow)

        audio_parts = await asyncio.gather(*[_run_part(p) for p in parts])
        return RawSynthesisOutput(
            audio_bytes=b"".join(audio_parts),
            audio_ext="mp3",
            provider_name=self.name,
        )
