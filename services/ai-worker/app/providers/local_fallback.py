from __future__ import annotations

import asyncio
import io
import math
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

from .base import RawSynthesisOutput, SynthesisRequest, TTSProvider


def _has_non_ascii_script(text: str) -> bool:
    return any(ord(ch) > 127 for ch in text)


def _synthesize_windows_sapi(
    text: str,
    out_wav: Path,
    txt_path: Path,
    gender: str,
    speed: float,
    language: str,
) -> bool:
    """Use built-in Windows System.Speech offline synthesizer when a compatible voice exists."""
    if sys.platform != "win32":
        return False

    txt_path.write_text(text, encoding="utf-8")
    sapi_rate = max(-6, min(6, int(round((speed - 1.0) * 6))))
    gender_pref = "Male" if gender == "male" else "Female"
    lang_prefix = language.lower().split("-")[0]
    require_matching_culture = lang_prefix != "en" or _has_non_ascii_script(text)

    ps_script = f"""
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {{
  $voices = @($synth.GetInstalledVoices() | Where-Object {{ $_.Enabled }})
  $langMatch = $voices | Where-Object {{ $_.VoiceInfo.Culture.Name.ToLower().StartsWith('{lang_prefix}') }}
  if ({'$true' if require_matching_culture else '$false'} -and (-not $langMatch)) {{
    exit 3
  }}
  $pool = if ($langMatch) {{ $langMatch }} else {{ $voices }}
  $match = $pool | Where-Object {{ $_.VoiceInfo.Gender -eq '{gender_pref}' }} | Select-Object -First 1
  if (-not $match) {{ $match = $pool | Select-Object -First 1 }}
  if ($match) {{ $synth.SelectVoice($match.VoiceInfo.Name) }}
  $synth.Rate = {sapi_rate}
  $textContent = [System.IO.File]::ReadAllText('{str(txt_path).replace("'", "''")}', [System.Text.Encoding]::UTF8)
  $synth.SetOutputToWaveFile('{str(out_wav).replace("'", "''")}')
  $synth.Speak($textContent)
}} finally {{
  $synth.Dispose()
}}
"""
    proc = subprocess.run(
        ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps_script],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    return proc.returncode == 0 and out_wav.exists() and out_wav.stat().st_size > 100


def _synthesize_offline_formant_wav(text: str, gender: str, speed: float) -> bytes:
    """Deterministic offline prosody-modulated WAV fallback (works in Docker/CI with zero deps)."""
    sr = 22050
    words = [w for w in text.strip().split() if w] or ["hello"]
    base_f0 = 128.0 if gender == "male" else 205.0
    sec_per_word = max(0.14, 0.24 / max(0.5, min(2.0, speed)))

    segments: list[np.ndarray] = []
    for idx, word in enumerate(words):
        dur = min(0.45, sec_per_word * (0.65 + 0.08 * min(len(word), 8)))
        n = int(sr * dur)
        t = np.linspace(0.0, dur, n, endpoint=False)

        pitch_shift = 1.0 + 0.08 * math.sin(idx * 1.15)
        f0 = base_f0 * pitch_shift * (1.0 - 0.12 * (t / max(dur, 1e-3)))

        phase = 2.0 * np.pi * np.cumsum(f0) / sr
        signal = (
            0.55 * np.sin(phase)
            + 0.28 * np.sin(2.0 * phase)
            + 0.14 * np.sin(3.0 * phase)
            + 0.06 * np.sin(5.0 * phase)
        )
        attack = max(1, int(0.08 * n))
        release = max(1, int(0.18 * n))
        env = np.ones(n, dtype=np.float64)
        env[:attack] = np.linspace(0.0, 1.0, attack)
        env[-release:] = np.linspace(1.0, 0.0, release)
        segments.append(signal * env * 0.45)

        pause_len = int(sr * (0.12 if word.endswith((",", ".", "!", "?", "।")) else 0.045))
        segments.append(np.zeros(pause_len, dtype=np.float64))

    audio = np.concatenate(segments)
    pcm = np.clip(audio * 32767.0, -32768, 32767).astype(np.int16)

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


class LocalFallbackProvider(TTSProvider):
    """Offline local CPU fallback: Windows SAPI (language-matched) -> deterministic WAV synth."""

    name = "local_sapi"

    async def synthesize(self, req: SynthesisRequest) -> RawSynthesisOutput:
        with tempfile.TemporaryDirectory(prefix="vox_sapi_") as tmpdir:
            tmp = Path(tmpdir)
            wav_path = tmp / "sapi.wav"
            txt_path = tmp / "input.txt"
            ok = await asyncio.to_thread(
                _synthesize_windows_sapi,
                req.text,
                wav_path,
                txt_path,
                req.gender,
                req.speed,
                req.language,
            )
            if ok:
                return RawSynthesisOutput(
                    audio_bytes=wav_path.read_bytes(),
                    audio_ext="wav",
                    provider_name="local_sapi",
                )

        wav_bytes = await asyncio.to_thread(
            _synthesize_offline_formant_wav,
            req.text,
            req.gender,
            req.speed,
        )
        return RawSynthesisOutput(
            audio_bytes=wav_bytes,
            audio_ext="wav",
            provider_name="offline_synth",
        )
