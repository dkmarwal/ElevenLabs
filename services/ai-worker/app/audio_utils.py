from __future__ import annotations

import json
import math
import os
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import numpy as np

from .config import settings


@dataclass
class ProcessedAudio:
    audio_bytes: bytes
    content_type: str
    format: Literal["mp3", "wav"]
    duration_ms: int
    sample_rate: int
    waveform_peaks: list[float]


@dataclass
class VoiceSampleAnalysis:
    valid: bool
    quality_score: int
    duration_sec: float
    rms_db: float
    peak_db: float
    snr_db: float
    clipping_ratio: float
    silence_ratio: float
    issues: list[str]
    summary: str


def _resolve_bin(name: str) -> str:
    found = shutil.which(name)
    return found or name


def check_ffmpeg_available() -> tuple[bool, str]:
    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    try:
        proc = subprocess.run(
            [ffmpeg_path, "-version"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if proc.returncode == 0:
            first_line = (proc.stdout or "").splitlines()[0] if proc.stdout else "ffmpeg available"
            return True, first_line
        return False, proc.stderr or "ffmpeg returned non-zero exit code"
    except Exception as exc:
        return False, str(exc)


def _extract_waveform_peaks(pcm_f32: np.ndarray, num_bars: int = 64) -> list[float]:
    if pcm_f32.size == 0:
        return [0.05] * num_bars
    abs_samples = np.abs(pcm_f32)
    chunks = np.array_split(abs_samples, num_bars)
    peaks = [float(np.max(c)) if c.size > 0 else 0.0 for c in chunks]
    max_peak = max(peaks) or 1.0
    normalized = [round(max(0.06, min(1.0, p / max_peak)), 3) for p in peaks]
    return normalized


def _build_atempo_filter(speed: float) -> str:
    clamped = max(0.5, min(2.0, float(speed)))
    if abs(clamped - 1.0) < 0.01:
        return ""
    return f"atempo={clamped:.3f},"


def normalize_and_transcode(
    raw_bytes: bytes,
    input_ext: str = "mp3",
    output_format: Literal["mp3", "wav"] = "mp3",
    speed: float = 1.0,
) -> ProcessedAudio:
    """Fast single-pass FFmpeg normalization (dynaudnorm), MP3/WAV transcoding, and waveform peaks."""
    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)

    with tempfile.TemporaryDirectory(prefix="vox_audio_") as tmpdir:
        tmp = Path(tmpdir)
        in_path = tmp / f"input.{input_ext.lstrip('.')}"
        out_path = tmp / f"output.{output_format}"
        pcm_path = tmp / "peaks.f32"
        in_path.write_bytes(raw_bytes)

        atempo = _build_atempo_filter(speed)
        filter_complex = (
            f"[0:a]{atempo}dynaudnorm=f=150:g=15,asplit=2[aout][apeaks];"
            f"[apeaks]aresample=8000,aformat=sample_fmts=flt:channel_layouts=mono[pout]"
        )

        cmd = [
            ffmpeg_path,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(in_path),
            "-filter_complex",
            filter_complex,
            "-map",
            "[aout]",
            "-ar",
            "44100",
            "-ac",
            "1",
        ]
        if output_format == "mp3":
            cmd += ["-c:a", "libmp3lame", "-b:a", "192k", str(out_path)]
        else:
            cmd += ["-c:a", "pcm_s16le", str(out_path)]

        cmd += [
            "-map",
            "[pout]",
            "-f",
            "f32le",
            "-acodec",
            "pcm_f32le",
            str(pcm_path),
        ]

        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120, check=False)
        if proc.returncode != 0 or not out_path.exists():
            raise RuntimeError(f"FFmpeg transcoding failed: {proc.stderr.strip()}")

        if pcm_path.exists():
            pcm_arr = np.fromfile(str(pcm_path), dtype=np.float32)
            peaks = _extract_waveform_peaks(pcm_arr)
            duration_ms = max(100, int(round((pcm_arr.size / 8000.0) * 1000)))
        else:
            peaks = [0.2] * 64
            duration_ms = 500

        out_bytes = out_path.read_bytes()
        content_type = "audio/mpeg" if output_format == "mp3" else "audio/wav"
        return ProcessedAudio(
            audio_bytes=out_bytes,
            content_type=content_type,
            format=output_format,
            duration_ms=duration_ms,
            sample_rate=44100,
            waveform_peaks=peaks,
        )


def analyze_voice_sample(audio_bytes: bytes, filename: str = "sample.wav") -> VoiceSampleAnalysis:
    """Validate uploaded/recorded voice sample duration, noise floor, clipping, and speech activity."""
    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    ext = Path(filename).suffix.lstrip(".") or "wav"

    with tempfile.TemporaryDirectory(prefix="vox_sample_") as tmpdir:
        tmp = Path(tmpdir)
        in_path = tmp / f"sample.{ext}"
        pcm_path = tmp / "mono16k.f32"
        in_path.write_bytes(audio_bytes)

        cmd = [
            ffmpeg_path,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(in_path),
            "-f",
            "f32le",
            "-acodec",
            "pcm_f32le",
            "-ar",
            "16000",
            "-ac",
            "1",
            str(pcm_path),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=45, check=False)
        if proc.returncode != 0 or not pcm_path.exists():
            return VoiceSampleAnalysis(
                valid=False,
                quality_score=0,
                duration_sec=0.0,
                rms_db=-96.0,
                peak_db=-96.0,
                snr_db=0.0,
                clipping_ratio=0.0,
                silence_ratio=1.0,
                issues=["Could not decode audio file. Please upload a valid WAV, MP3, M4A, or WebM sample."],
                summary="Audio decoding failed",
            )

        samples = np.fromfile(str(pcm_path), dtype=np.float32)
        if samples.size == 0:
            return VoiceSampleAnalysis(
                valid=False,
                quality_score=0,
                duration_sec=0.0,
                rms_db=-96.0,
                peak_db=-96.0,
                snr_db=0.0,
                clipping_ratio=0.0,
                silence_ratio=1.0,
                issues=["Audio sample is empty."],
                summary="Empty audio file",
            )

        duration_sec = round(float(samples.size) / 16000.0, 2)
        abs_samples = np.abs(samples)
        rms = float(np.sqrt(np.mean(np.square(samples))))
        peak = float(np.max(abs_samples))

        rms_db = round(20.0 * math.log10(max(rms, 1e-6)), 1)
        peak_db = round(20.0 * math.log10(max(peak, 1e-6)), 1)
        clipping_ratio = round(float(np.mean(abs_samples >= 0.985)), 4)

        # Frame-level energy (25ms frames) for noise-floor SNR and silence ratio
        frame_len = 400
        usable = (samples.size // frame_len) * frame_len
        if usable >= frame_len:
            frames = samples[:usable].reshape(-1, frame_len)
            frame_rms = np.sqrt(np.mean(np.square(frames), axis=1))
            noise_floor = float(np.percentile(frame_rms, 15))
            speech_level = float(np.percentile(frame_rms, 85))
            snr_db = round(20.0 * math.log10(max(speech_level, 1e-6) / max(noise_floor, 1e-6)), 1)
            silence_ratio = round(float(np.mean(frame_rms < 0.008)), 3)
        else:
            snr_db = 12.0
            silence_ratio = 0.0

        issues: list[str] = []
        score = 100

        if duration_sec < 5.0:
            issues.append(f"Sample is too short ({duration_sec}s). Record or upload at least 10 seconds (minimum 5s).")
            score -= 45
        elif duration_sec < 10.0:
            issues.append(f"Sample is {duration_sec}s; 10–30 seconds yields better voice fidelity.")
            score -= 10
        elif duration_sec > 60.0:
            issues.append(f"Sample is {duration_sec}s; trimming to 10–30 seconds is recommended.")
            score -= 5

        if rms_db < -42.0 or silence_ratio > 0.78:
            issues.append("Audio signal is too quiet or mostly silent. Speak closer to the microphone.")
            score -= 35

        if clipping_ratio > 0.02:
            issues.append("Audio has noticeable clipping/distortion. Lower microphone gain.")
            score -= 20

        if snr_db < 8.0 and duration_sec >= 5.0:
            issues.append("High background noise detected. Use a quieter room for cleaner cloning.")
            score -= 15

        score = max(0, min(100, score))
        valid = duration_sec >= 5.0 and rms_db >= -42.0 and silence_ratio <= 0.80 and score >= 45

        if valid and not issues:
            summary = f"Studio-ready sample ({duration_sec}s, {snr_db} dB SNR)."
        elif valid:
            summary = f"Accepted with notes ({duration_sec}s, score {score}/100)."
        else:
            summary = issues[0] if issues else "Sample failed quality validation."

        return VoiceSampleAnalysis(
            valid=valid,
            quality_score=score,
            duration_sec=duration_sec,
            rms_db=rms_db,
            peak_db=peak_db,
            snr_db=snr_db,
            clipping_ratio=clipping_ratio,
            silence_ratio=silence_ratio,
            issues=issues,
            summary=summary,
        )


def merge_voice_samples(
    existing_wav_bytes: bytes,
    new_audio_bytes: bytes,
    new_ext: str = "wav",
    max_duration_sec: float = 180.0,
) -> bytes:
    """Concatenate an existing reference WAV with a new audio recording/upload and normalize."""
    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    ext = new_ext.lstrip(".") or "wav"

    with tempfile.TemporaryDirectory(prefix="vox_merge_") as tmpdir:
        tmp = Path(tmpdir)
        part1 = tmp / "existing.wav"
        part2 = tmp / f"new.{ext}"
        merged = tmp / "merged.wav"

        part1.write_bytes(existing_wav_bytes)
        part2.write_bytes(new_audio_bytes)

        cmd = [
            ffmpeg_path,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(part1),
            "-i",
            str(part2),
            "-filter_complex",
            (
                "[0:a]aresample=44100,aformat=sample_fmts=s16:channel_layouts=mono[a0];"
                "[1:a]aresample=44100,aformat=sample_fmts=s16:channel_layouts=mono[a1];"
                "[a0][a1]concat=n=2:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11[out]"
            ),
            "-map",
            "[out]",
            "-t",
            str(max_duration_sec),
            "-c:a",
            "pcm_s16le",
            str(merged),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60, check=False)
        if proc.returncode != 0 or not merged.exists():
            raise RuntimeError(f"FFmpeg sample merge failed: {proc.stderr.strip()}")
        return merged.read_bytes()
