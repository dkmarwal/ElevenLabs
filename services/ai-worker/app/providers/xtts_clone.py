from __future__ import annotations

import asyncio
import logging
import os
import re
import tempfile
import threading
from pathlib import Path

from .base import RawSynthesisOutput, SynthesisRequest, TTSProvider

logger = logging.getLogger(__name__)

_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_XTTS_LOCK = threading.Lock()
_XTTS_MODEL = None


def _detect_xtts_language(text: str, requested_language: str) -> str:
    if _DEVANAGARI_RE.search(text):
        return "hi"
    if requested_language.lower().startswith("hi"):
        return "hi"
    return "en"


def _patch_torchaudio_soundfile() -> None:
    """Use soundfile for torchaudio.load/save when Windows lacks FFmpeg shared DLLs for torchcodec."""
    import numpy as np
    import soundfile as sf
    import torch
    import torchaudio

    if getattr(torchaudio, "_vox_soundfile_patched", False):
        return

    orig_load = torchaudio.load
    orig_save = torchaudio.save

    def _safe_load(uri, *args, **kwargs):
        try:
            data, sr = sf.read(str(uri), dtype="float32", always_2d=True)
            tensor = torch.from_numpy(np.ascontiguousarray(data.T))
            return tensor, int(sr)
        except Exception:
            return orig_load(uri, *args, **kwargs)

    def _safe_save(uri, src, sample_rate, *args, **kwargs):
        try:
            arr = src.detach().cpu().numpy()
            if arr.ndim == 2:
                arr = arr.T
            sf.write(str(uri), arr, int(sample_rate))
        except Exception:
            return orig_save(uri, src, sample_rate, *args, **kwargs)

    torchaudio.load = _safe_load
    torchaudio.save = _safe_save
    torchaudio._vox_soundfile_patched = True


def _get_xtts_model():
    global _XTTS_MODEL
    if _XTTS_MODEL is not None:
        return _XTTS_MODEL
    with _XTTS_LOCK:
        if _XTTS_MODEL is not None:
            return _XTTS_MODEL
        os.environ.setdefault("COQUI_TOS_AGREED", "1")
        _patch_torchaudio_soundfile()
        import torch
        from TTS.api import TTS

        device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info("Loading XTTS-v2 voice cloning model on %s...", device)
        _XTTS_MODEL = TTS("tts_models/multilingual/multi-dataset/xtts_v2").to(device)
        return _XTTS_MODEL


class XTTSCloneProvider(TTSProvider):
    """Zero-shot multilingual (English + Hindi) voice cloning using Coqui XTTS-v2."""

    name = "xtts_v2"

    def _synthesize_sync(self, req: SynthesisRequest) -> bytes:
        if not req.sample_audio_bytes:
            raise RuntimeError("Reference voice sample WAV is required for XTTS-v2 voice cloning.")

        tts = _get_xtts_model()
        lang = _detect_xtts_language(req.text, req.language)

        with tempfile.TemporaryDirectory(prefix="vox_xtts_") as tmpdir:
            tmp = Path(tmpdir)
            ref_wav = tmp / "speaker.wav"
            out_wav = tmp / "output.wav"
            ref_wav.write_bytes(req.sample_audio_bytes)

            tts.tts_to_file(
                text=req.text,
                speaker_wav=str(ref_wav),
                language=lang,
                file_path=str(out_wav),
                speed=max(0.5, min(2.0, float(req.speed))),
                split_sentences=True,
            )
            if not out_wav.exists() or out_wav.stat().st_size == 0:
                raise RuntimeError("XTTS-v2 generated empty audio output.")
            return out_wav.read_bytes()

    async def synthesize(self, req: SynthesisRequest) -> RawSynthesisOutput:
        wav_bytes = await asyncio.to_thread(self._synthesize_sync, req)
        return RawSynthesisOutput(
            audio_bytes=wav_bytes,
            audio_ext="wav",
            provider_name=self.name,
        )
