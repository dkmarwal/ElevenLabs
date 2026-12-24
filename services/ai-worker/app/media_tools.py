from __future__ import annotations

import io
import math
import subprocess
import tempfile
import threading
import wave
from pathlib import Path
from typing import Literal

import numpy as np
from deep_translator import GoogleTranslator
from scipy import signal as sp_signal

from .audio_utils import ProcessedAudio, _extract_waveform_peaks, _resolve_bin, normalize_and_transcode
from .config import settings

_WHISPER_LOCK = threading.Lock()
_WHISPER_MODEL = None


def _to_wav_bytes(samples: np.ndarray, sr: int = 44100) -> bytes:
    clipped = np.clip(samples, -0.98, 0.98)
    pcm = (clipped * 32767.0).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


def _bandpass(x: np.ndarray, low: float, high: float, sr: int = 44100) -> np.ndarray:
    nyq = 0.5 * sr
    lo = max(0.001, min(0.95, low / nyq))
    hi = max(lo + 0.01, min(0.99, high / nyq))
    sos = sp_signal.butter(4, [lo, hi], btype="band", output="sos")
    return sp_signal.sosfilt(sos, x)


def generate_sound_effect(
    prompt: str,
    duration_sec: float = 4.0,
    looping: bool = False,
) -> ProcessedAudio:
    """Synthesize procedural DSP sound effects matched to prompt keywords + FFmpeg mastering."""
    sr = 44100
    dur = max(1.0, min(15.0, float(duration_sec)))
    n = int(sr * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    rng = np.random.default_rng(abs(hash(prompt)) % (2**32))
    p = prompt.lower()

    audio = np.zeros(n, dtype=np.float64)

    if any(k in p for k in ("pop", "click", "ui", "alert", "notification", "ping", "chime")):
        freq = 880.0 if "alert" in p or "ping" in p else 520.0
        env = np.exp(-t * (14.0 if "pop" in p or "click" in p else 6.0))
        sweep = freq * (1.0 + 0.65 * np.exp(-t * 35.0))
        phase = 2.0 * np.pi * np.cumsum(sweep) / sr
        audio += (0.75 * np.sin(phase) + 0.25 * np.sin(2.0 * phase)) * env
        if "alert" in p:
            idx2 = int(0.28 * sr)
            if idx2 < n:
                t2 = np.linspace(0.0, dur - 0.28, n - idx2, endpoint=False)
                audio[idx2:] += 0.65 * np.sin(2 * np.pi * 1175.0 * t2) * np.exp(-t2 * 7.5)
    elif any(k in p for k in ("rain", "wind", "ocean", "water", "ambien", "purr", "forest")):
        noise = rng.normal(0.0, 1.0, n)
        if "purr" in p:
            lfo = 0.5 + 0.5 * np.sin(2 * np.pi * 26.0 * t)
            audio += _bandpass(noise, 70, 320, sr) * lfo * 2.4
            audio += 0.25 * np.sin(2 * np.pi * 52.0 * t) * lfo
        else:
            low = 300 if "wind" in p else 650
            high = 1400 if "wind" in p else 6500
            bed = _bandpass(noise, low, high, sr) * 1.4
            mod = 0.75 + 0.25 * np.sin(2 * np.pi * 0.35 * t)
            audio += bed * mod
            if "rain" in p:
                # Subtle raindrop impulses
                drops = (rng.random(n) > 0.9985).astype(np.float64) * rng.uniform(0.3, 0.9, n)
                audio += _bandpass(drops, 1800, 7500, sr) * 1.8
    elif any(k in p for k in ("boom", "bass", "braam", "impact", "explosion", "thunder")):
        f_sweep = 150.0 * np.exp(-t * 2.8) + 38.0
        phase = 2.0 * np.pi * np.cumsum(f_sweep) / sr
        sub = np.sin(phase) * np.exp(-t * 1.35)
        rumble = _bandpass(rng.normal(0.0, 1.0, n), 55, 950, sr) * np.exp(-t * 1.1) * 2.2
        audio += 0.85 * sub + 0.65 * rumble
    elif any(k in p for k in ("riser", "whoosh", "sweep", "tension", "cinematic", "transition")):
        noise = rng.normal(0.0, 1.0, n)
        if "riser" in p or "tension" in p:
            ramp = np.linspace(0.05, 1.0, n) ** 1.7
            f = np.linspace(90.0, 880.0, n)
        else:
            ramp = np.exp(-((t - dur * 0.45) ** 2) / (2 * (dur * 0.16) ** 2))
            f = 220.0 + 480.0 * ramp
        tone = np.sin(2 * np.pi * np.cumsum(f) / sr)
        whoosh = _bandpass(noise, 250, 4200, sr) * 1.8
        audio += (0.45 * tone + 0.75 * whoosh) * ramp
    elif any(k in p for k in ("footstep", "gravel", "step", "walk")):
        step_times = np.arange(0.15, max(0.3, dur - 0.2), 0.48)
        noise = rng.normal(0.0, 1.0, n)
        crunch = _bandpass(noise, 400, 4800, sr) * 2.4
        env = np.zeros(n, dtype=np.float64)
        for st in step_times:
            idx = int(st * sr)
            span = min(int(0.14 * sr), n - idx)
            if span > 0:
                lt = np.linspace(0.0, 0.14, span, endpoint=False)
                env[idx : idx + span] += np.exp(-lt * 26.0)
        audio += crunch * env
    else:
        # Shimmer / magic / metallic synth texture
        noise = _bandpass(rng.normal(0.0, 1.0, n), 500, 6000, sr)
        freqs = [261.63, 329.63, 392.0, 523.25, 659.25]
        shimmer = sum(np.sin(2 * np.pi * f * t) for f in freqs) / len(freqs)
        env = np.minimum(1.0, t / 0.15) * np.exp(-t * (1.2 / max(1.0, dur * 0.4)))
        audio += (0.65 * shimmer + 0.45 * noise) * env

    if looping and n > int(0.3 * sr):
        fade_n = int(0.15 * sr)
        fade_out = np.linspace(1.0, 0.0, fade_n)
        fade_in = np.linspace(0.0, 1.0, fade_n)
        head = audio[:fade_n].copy()
        tail = audio[-fade_n:].copy()
        audio[:fade_n] = head * fade_in + tail * fade_out
        audio = audio[:-fade_n]

    wav_bytes = _to_wav_bytes(audio, sr)
    return normalize_and_transcode(wav_bytes, input_ext="wav", output_format="mp3", speed=1.0)


def _probe_audio_duration_sec(audio_bytes: bytes, ext: str) -> float:
    """Measure audio duration via FFmpeg PCM decode without requiring ffprobe."""
    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    with tempfile.TemporaryDirectory(prefix="vox_dur_") as tmpdir:
        tmp = Path(tmpdir)
        in_path = tmp / f"in.{ext.lstrip('.') or 'mp3'}"
        pcm_path = tmp / "mono8k.f32"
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
            "8000",
            "-ac",
            "1",
            str(pcm_path),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60, check=False)
        if proc.returncode == 0 and pcm_path.exists():
            arr = np.fromfile(str(pcm_path), dtype=np.float32)
            if arr.size > 0:
                return max(0.5, float(arr.size) / 8000.0)
    return 5.0


def generate_music_track(
    prompt: str,
    duration_sec: float = 16.0,
    bpm: int = 120,
    fade_in_sec: float = 0.0,
    loop_friendly: bool = False,
) -> ProcessedAudio:
    """Synthesize a rhythmic or emotional cinematic music track (pads + strings + piano/percussion)."""
    sr = 44100
    p = prompt.lower()
    cinematic = any(
        k in p
        for k in (
            "emotional",
            "inspirational",
            "cinematic",
            "motivational",
            "dramatic",
            "orchestral",
            "heartfelt",
            "inspir",
            "documentary",
            "भावुक",
            "प्रेरणादायक",
            "इमोशनल",
            "धीरे",
        )
    )
    minor = any(
        k in p
        for k in ("melancholy", "sad", "piano", "dark", "lo-fi", "lofi", "ambient", "emotional", "भावुक")
    )
    upbeat_drums = any(k in p for k in ("drum", "beat", "hip", "trap", "edm", "dance", "energetic", "rock", "pop"))
    effective_bpm = 76 if (cinematic and not upbeat_drums and bpm == 120) else bpm
    effective_bpm = max(60, min(170, int(effective_bpm)))

    beat_sec = 60.0 / effective_bpm
    bar_sec = beat_sec * 4.0
    if loop_friendly:
        # Snap to exact 4-bar cycle so FFmpeg stream_loop stitches seamlessly without click or beat jump
        dur = 4.0 * bar_sec
    else:
        dur = max(4.0, min(45.0, float(duration_sec)))

    n = int(sr * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    rng = np.random.default_rng(abs(hash(prompt)) % (2**32))

    # Root + 4-bar progression in Hz
    if cinematic and not any(k in p for k in ("dark", "sad")):
        # Inspirational rising progression: Am7 -> Fmaj7 -> C -> G (warm emotional lift)
        chords = [
            [220.0, 261.63, 329.63, 392.00],  # Am7
            [174.61, 220.0, 261.63, 329.63],  # Fmaj7
            [261.63, 329.63, 392.00, 523.25], # C
            [196.00, 246.94, 293.66, 392.00], # G
        ]
    elif minor:
        chords = [
            [220.0, 261.63, 329.63],  # Am
            [174.61, 220.0, 261.63],  # F
            [130.81, 164.81, 196.0],  # C
            [196.0, 246.94, 293.66],  # G
        ]
    else:
        chords = [
            [261.63, 329.63, 392.00],  # C
            [196.00, 246.94, 293.66],  # G
            [220.00, 261.63, 329.63],  # Am
            [174.61, 220.00, 261.63],  # F
        ]

    total_beats = int(dur / beat_sec)
    mix = np.zeros(n, dtype=np.float64)

    # Lush string/warm pad per bar with gentle vibrato/shimmer when cinematic
    num_bars = max(1, int(math.ceil(dur / bar_sec)))
    for idx in range(num_bars):
        start_s = idx * bar_sec
        end_s = min(dur, (idx + 1) * bar_sec)
        s_i = int(start_s * sr)
        e_i = int(end_s * sr)
        if e_i <= s_i:
            continue
        lt = t[s_i:e_i] - start_s
        chord = chords[idx % len(chords)]

        if cinematic:
            pad = sum(
                0.7 * np.sin(2 * np.pi * f * lt)
                + 0.25 * np.sin(2 * np.pi * (f * 2.0) * lt)
                + 0.15 * np.sin(2 * np.pi * (f * 0.5) * lt)
                for f in chord
            ) / len(chord)
            swell = 0.72 + 0.28 * np.sin(np.pi * lt / max(0.2, end_s - start_s))
            edge = np.minimum(1.0, lt / 0.14) * np.minimum(1.0, np.maximum(0.0, (end_s - start_s - lt) / 0.16))
            mix[s_i:e_i] += 0.34 * pad * swell * edge
            bass_f = chord[0] * 0.5
            mix[s_i:e_i] += 0.26 * np.sin(2 * np.pi * bass_f * lt) * edge
        else:
            pad = sum(np.sin(2 * np.pi * f * lt) + 0.3 * np.sin(4 * np.pi * f * lt) for f in chord) / len(chord)
            pad_env = np.minimum(1.0, lt / 0.08) * np.minimum(1.0, np.maximum(0.0, (end_s - start_s - lt) / 0.12))
            mix[s_i:e_i] += 0.28 * pad * pad_env
            bass_f = chord[0] * 0.5
            bass_env = 0.55 + 0.45 * np.sin(2 * np.pi * lt / beat_sec)
            mix[s_i:e_i] += 0.32 * np.sin(2 * np.pi * bass_f * lt) * bass_env

    # Arpeggiated piano + optional percussion per 8th note
    eighth = beat_sec / 2.0
    suppress_drums = (cinematic and not upbeat_drums) or any(k in p for k in ("ambient", "solo piano", "soft"))
    for step in range(total_beats * 2):
        st = step * eighth
        idx = int(st * sr)
        if idx >= n:
            break

        if step % 4 == 0 and not suppress_drums:
            span = min(int(0.18 * sr), n - idx)
            kt = np.linspace(0.0, span / sr, span, endpoint=False)
            kf = 125.0 * np.exp(-kt * 26.0) + 46.0
            kick = np.sin(2 * np.pi * np.cumsum(kf) / sr) * np.exp(-kt * 16.0)
            mix[idx : idx + span] += 0.55 * kick

        if step % 8 in (2, 6) and not suppress_drums:
            span = min(int(0.14 * sr), n - idx)
            st_t = np.linspace(0.0, span / sr, span, endpoint=False)
            snare = _bandpass(rng.normal(0.0, 1.0, span), 900, 6500, sr) * np.exp(-st_t * 24.0)
            mix[idx : idx + span] += 0.35 * snare

        bar_idx = int(st / bar_sec)
        chord = chords[bar_idx % len(chords)]
        note_f = chord[step % len(chord)] * (2.0 if step % 4 == 3 else 1.0)
        span = min(int((0.65 if cinematic else 0.32) * sr), n - idx)
        nt = np.linspace(0.0, span / sr, span, endpoint=False)
        decay = 4.8 if cinematic else 9.0
        pluck = (0.75 * np.sin(2 * np.pi * note_f * nt) + 0.25 * np.sin(4 * np.pi * note_f * nt)) * np.exp(
            -nt * decay
        )
        # Soft piano attack (12ms)
        atk = min(span, int(0.012 * sr))
        if atk > 0:
            pluck[:atk] *= np.linspace(0.0, 1.0, atk)
        mix[idx : idx + span] += (0.20 if cinematic else 0.22) * pluck

    if not loop_friendly:
        effective_fade_in = float(fade_in_sec)
        if effective_fade_in <= 0.0 and any(k in p for k in ("धीरे", "fade", "gradual", "slowly", "begin", "शुरू")):
            effective_fade_in = min(dur * 0.35, 3.2)
        if effective_fade_in > 0.05:
            fi = min(n, int(effective_fade_in * sr))
            mix[:fi] *= np.linspace(0.0, 1.0, fi) ** 1.4

        fade = min(n, int(0.8 * sr))
        mix[-fade:] *= np.linspace(1.0, 0.0, fade)

    wav_bytes = _to_wav_bytes(mix, sr)
    out_fmt: Literal["mp3", "wav"] = "wav" if loop_friendly else "mp3"
    return normalize_and_transcode(wav_bytes, input_ext="wav", output_format=out_fmt, speed=1.0)


def mix_voice_with_bgm(
    voice_bytes: bytes,
    voice_ext: str,
    music_prompt: str,
    fade_in: bool = True,
    bgm_volume: float = 0.20,
    output_format: Literal["mp3", "wav"] = "mp3",
) -> ProcessedAudio:
    """Generate matching cinematic/emotional BGM and gently mix it behind a voiceover of any duration."""
    voice_dur_sec = _probe_audio_duration_sec(voice_bytes, voice_ext)
    intro_lead_sec = 1.4 if fade_in else 0.0
    tail_sec = 2.0
    total_dur_sec = intro_lead_sec + voice_dur_sec + tail_sec

    bgm_loop = generate_music_track(
        prompt=music_prompt or "Emotional inspirational cinematic background music",
        duration_sec=16.0,
        bpm=76,
        fade_in_sec=0.0,
        loop_friendly=True,
    )

    safe_vol = max(0.06, min(0.55, float(bgm_volume)))
    fade_in_dur = min(total_dur_sec * 0.45, 3.2 if fade_in else 0.4)
    fade_out_dur = min(total_dur_sec * 0.35, 2.2)
    fade_out_start = max(0.2, total_dur_sec - fade_out_dur)
    intro_delay_ms = max(0, int(round(intro_lead_sec * 1000)))

    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    with tempfile.TemporaryDirectory(prefix="vox_bgm_") as tmpdir:
        tmp = Path(tmpdir)
        voice_path = tmp / f"voice.{voice_ext.lstrip('.') or 'mp3'}"
        bgm_path = tmp / f"bgm.{bgm_loop.format}"
        out_path = tmp / f"mastered.{output_format}"
        pcm_path = tmp / "peaks.f32"

        voice_path.write_bytes(voice_bytes)
        bgm_path.write_bytes(bgm_loop.audio_bytes)

        delay_filter = f",adelay={intro_delay_ms}|{intro_delay_ms}" if intro_delay_ms > 0 else ""
        filter_complex = (
            f"[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono,volume=1.35{delay_filter}[v];"
            f"[1:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono,"
            f"volume={safe_vol:.2f},afade=t=in:st=0:d={fade_in_dur:.2f},"
            f"afade=t=out:st={fade_out_start:.2f}:d={fade_out_dur:.2f}[m];"
            f"[v][m]amix=inputs=2:duration=longest:dropout_transition=2,"
            f"dynaudnorm=f=150:g=15,asplit=2[aout][apeaks];"
            f"[apeaks]aresample=8000,aformat=sample_fmts=flt:channel_layouts=mono[pout]"
        )

        cmd = [
            ffmpeg_path,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(voice_path),
            "-stream_loop",
            "-1",
            "-t",
            f"{total_dur_sec:.3f}",
            "-i",
            str(bgm_path),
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
        cmd += ["-map", "[pout]", "-f", "f32le", "-acodec", "pcm_f32le", str(pcm_path)]

        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180, check=False)
        if proc.returncode != 0 or not out_path.exists():
            raise RuntimeError(f"Voice + BGM mixing failed: {proc.stderr.strip()}")

        pcm_arr = (
            np.fromfile(str(pcm_path), dtype=np.float32) if pcm_path.exists() else np.array([], dtype=np.float32)
        )
        peaks = _extract_waveform_peaks(pcm_arr)
        duration_ms = max(100, int(round((pcm_arr.size / 8000.0) * 1000))) if pcm_arr.size else 500
        return ProcessedAudio(
            audio_bytes=out_path.read_bytes(),
            content_type="audio/mpeg" if output_format == "mp3" else "audio/wav",
            format=output_format,
            duration_ms=duration_ms,
            sample_rate=44100,
            waveform_peaks=peaks,
        )


def isolate_voice(audio_bytes: bytes, filename: str = "input.wav") -> ProcessedAudio:
    """Remove background noise, rumble, and hiss using FFmpeg FFT denoiser + speech EQ."""
    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    ext = Path(filename).suffix.lstrip(".") or "wav"

    with tempfile.TemporaryDirectory(prefix="vox_iso_") as tmpdir:
        tmp = Path(tmpdir)
        in_path = tmp / f"input.{ext}"
        out_path = tmp / "isolated.mp3"
        pcm_path = tmp / "peaks.f32"
        in_path.write_bytes(audio_bytes)

        filter_complex = (
            "[0:a]highpass=f=85,lowpass=f=8500,afftdn=nf=-25:tn=1,"
            "acompressor=threshold=-20dB:ratio=2.5:attack=5:release=60,"
            "dynaudnorm=f=150:g=15,asplit=2[aout][apeaks];"
            "[apeaks]aresample=8000,aformat=sample_fmts=flt:channel_layouts=mono[pout]"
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
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(out_path),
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
            raise RuntimeError(f"Voice isolation failed: {proc.stderr.strip()}")

        pcm_arr = np.fromfile(str(pcm_path), dtype=np.float32) if pcm_path.exists() else np.array([], dtype=np.float32)
        peaks = _extract_waveform_peaks(pcm_arr)
        duration_ms = max(100, int(round((pcm_arr.size / 8000.0) * 1000))) if pcm_arr.size else 500
        return ProcessedAudio(
            audio_bytes=out_path.read_bytes(),
            content_type="audio/mpeg",
            format="mp3",
            duration_ms=duration_ms,
            sample_rate=44100,
            waveform_peaks=peaks,
        )


def _get_whisper_model():
    global _WHISPER_MODEL
    if _WHISPER_MODEL is not None:
        return _WHISPER_MODEL
    with _WHISPER_LOCK:
        if _WHISPER_MODEL is not None:
            return _WHISPER_MODEL
        import os
        from faster_whisper import WhisperModel

        model_size = os.getenv("WHISPER_MODEL", "small")
        _WHISPER_MODEL = WhisperModel(model_size, device="cpu", compute_type="int8")
        return _WHISPER_MODEL


def transcribe_audio(
    audio_bytes: bytes,
    filename: str = "audio.wav",
    language: str | None = None,
) -> dict:
    """Transcribe speech from audio/video using faster-whisper with speech normalization & VAD."""
    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    ext = Path(filename).suffix.lstrip(".") or "wav"

    with tempfile.TemporaryDirectory(prefix="vox_stt_") as tmpdir:
        tmp = Path(tmpdir)
        in_path = tmp / f"input.{ext}"
        wav_path = tmp / "mono16k.wav"
        in_path.write_bytes(audio_bytes)

        # Normalize mic gain and strip low rumble before Whisper ASR
        cmd = [
            ffmpeg_path,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(in_path),
            "-vn",
            "-af",
            "highpass=f=80,dynaudnorm=f=150:g=15",
            "-ar",
            "16000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(wav_path),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120, check=False)
        if proc.returncode != 0 or not wav_path.exists():
            raise RuntimeError(f"Could not extract audio for transcription: {proc.stderr.strip()}")

        import soundfile as sf

        audio_f32, _sr = sf.read(str(wav_path), dtype="float32")
        if audio_f32.ndim > 1:
            audio_f32 = np.mean(audio_f32, axis=1).astype(np.float32)

        model = _get_whisper_model()
        lang_arg = None if not language or language == "auto" else language.split("-")[0]
        segments_iter, info = model.transcribe(
            audio_f32,
            language=lang_arg,
            beam_size=5,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 350},
            condition_on_previous_text=False,
            no_speech_threshold=0.6,
        )

        segments = []
        full_parts = []
        for idx, seg in enumerate(segments_iter):
            txt = seg.text.strip()
            if not txt:
                continue
            full_parts.append(txt)
            segments.append(
                {
                    "id": idx + 1,
                    "start": round(float(seg.start), 2),
                    "end": round(float(seg.end), 2),
                    "text": txt,
                }
            )

        return {
            "language": info.language,
            "language_probability": round(float(info.language_probability), 3),
            "duration_sec": round(float(info.duration), 2),
            "text": " ".join(full_parts),
            "segments": segments,
        }


def translate_text(text: str, target_language: str) -> str:
    clean = text.strip()
    if not clean:
        return ""
    tgt = target_language.lower().split("-")[0]
    return GoogleTranslator(source="auto", target=tgt).translate(clean)


def concat_audio_clips(
    clips: list[tuple[bytes, str]],
    output_format: Literal["mp3", "wav"] = "mp3",
    gap_sec: float = 0.25,
) -> ProcessedAudio:
    """Concatenate ordered audio clips with optional silence gap into one mastered clip."""
    if not clips:
        raise ValueError("At least one audio clip is required.")

    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    with tempfile.TemporaryDirectory(prefix="vox_concat_") as tmpdir:
        tmp = Path(tmpdir)
        inputs: list[str] = []
        filter_parts: list[str] = []
        stream_labels: list[str] = []

        for idx, (clip_bytes, ext) in enumerate(clips):
            p = tmp / f"clip_{idx}.{ext.lstrip('.') or 'mp3'}"
            p.write_bytes(clip_bytes)
            inputs += ["-i", str(p)]
            filter_parts.append(
                f"[{idx}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono[a{idx}]"
            )
            stream_labels.append(f"[a{idx}]")
            if gap_sec > 0 and idx < len(clips) - 1:
                filter_parts.append(
                    f"aevalsrc=0:channel_layout=mono:sample_rate=44100:d={gap_sec}[g{idx}]"
                )
                stream_labels.append(f"[g{idx}]")

        out_path = tmp / f"merged.{output_format}"
        pcm_path = tmp / "peaks.f32"
        concat_inputs = "".join(stream_labels)
        n_segs = len(stream_labels)
        filter_complex = (
            f"{';'.join(filter_parts)};"
            f"{concat_inputs}concat=n={n_segs}:v=0:a=1,dynaudnorm=f=150:g=15,asplit=2[aout][apeaks];"
            f"[apeaks]aresample=8000,aformat=sample_fmts=flt:channel_layouts=mono[pout]"
        )

        cmd = [
            ffmpeg_path,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            *inputs,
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
        cmd += ["-map", "[pout]", "-f", "f32le", "-acodec", "pcm_f32le", str(pcm_path)]

        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180, check=False)
        if proc.returncode != 0 or not out_path.exists():
            raise RuntimeError(f"Audio concatenation failed: {proc.stderr.strip()}")

        pcm_arr = np.fromfile(str(pcm_path), dtype=np.float32) if pcm_path.exists() else np.array([], dtype=np.float32)
        peaks = _extract_waveform_peaks(pcm_arr)
        duration_ms = max(100, int(round((pcm_arr.size / 8000.0) * 1000))) if pcm_arr.size else 500
        return ProcessedAudio(
            audio_bytes=out_path.read_bytes(),
            content_type="audio/mpeg" if output_format == "mp3" else "audio/wav",
            format=output_format,
            duration_ms=duration_ms,
            sample_rate=44100,
            waveform_peaks=peaks,
        )


def mix_audio_tracks(
    tracks: list[tuple[bytes, str, float, float]],
    output_format: Literal["mp3", "wav"] = "mp3",
) -> ProcessedAudio:
    """Mix multiple audio tracks (bytes, ext, volume, delay_sec) into one mastered audio file."""
    if not tracks:
        raise ValueError("At least one audio track is required.")

    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    with tempfile.TemporaryDirectory(prefix="vox_mix_") as tmpdir:
        tmp = Path(tmpdir)
        inputs: list[str] = []
        filter_parts: list[str] = []
        mix_labels: list[str] = []

        for idx, (data, ext, vol, delay_sec) in enumerate(tracks):
            p = tmp / f"track_{idx}.{ext.lstrip('.') or 'mp3'}"
            p.write_bytes(data)
            inputs += ["-i", str(p)]
            delay_ms = max(0, int(round(delay_sec * 1000)))
            safe_vol = max(0.05, min(2.0, float(vol)))
            delay_filter = f",adelay={delay_ms}|{delay_ms}" if delay_ms > 0 else ""
            filter_parts.append(
                f"[{idx}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono,"
                f"volume={safe_vol:.2f}{delay_filter}[t{idx}]"
            )
            mix_labels.append(f"[t{idx}]")

        out_path = tmp / f"mixed.{output_format}"
        pcm_path = tmp / "peaks.f32"
        filter_complex = (
            f"{';'.join(filter_parts)};"
            f"{''.join(mix_labels)}amix=inputs={len(tracks)}:duration=longest:dropout_transition=2,"
            f"dynaudnorm=f=150:g=15,asplit=2[aout][apeaks];"
            f"[apeaks]aresample=8000,aformat=sample_fmts=flt:channel_layouts=mono[pout]"
        )

        cmd = [
            ffmpeg_path,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            *inputs,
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
        cmd += ["-map", "[pout]", "-f", "f32le", "-acodec", "pcm_f32le", str(pcm_path)]

        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180, check=False)
        if proc.returncode != 0 or not out_path.exists():
            raise RuntimeError(f"Audio mixing failed: {proc.stderr.strip()}")

        pcm_arr = np.fromfile(str(pcm_path), dtype=np.float32) if pcm_path.exists() else np.array([], dtype=np.float32)
        peaks = _extract_waveform_peaks(pcm_arr)
        duration_ms = max(100, int(round((pcm_arr.size / 8000.0) * 1000))) if pcm_arr.size else 500
        return ProcessedAudio(
            audio_bytes=out_path.read_bytes(),
            content_type="audio/mpeg" if output_format == "mp3" else "audio/wav",
            format=output_format,
            duration_ms=duration_ms,
            sample_rate=44100,
            waveform_peaks=peaks,
        )


def render_audiogram_video(
    audio_bytes: bytes,
    audio_ext: str = "mp3",
    image_bytes: bytes | None = None,
    image_ext: str = "png",
) -> bytes:
    """Render a 1280x720 MP4 video combining background image/canvas + live animated audio waveform."""
    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    with tempfile.TemporaryDirectory(prefix="vox_vid_") as tmpdir:
        tmp = Path(tmpdir)
        audio_path = tmp / f"audio.{audio_ext.lstrip('.') or 'mp3'}"
        out_mp4 = tmp / "output.mp4"
        audio_path.write_bytes(audio_bytes)

        if image_bytes:
            img_path = tmp / f"bg.{image_ext.lstrip('.') or 'png'}"
            img_path.write_bytes(image_bytes)
            cmd = [
                ffmpeg_path,
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-loop",
                "1",
                "-i",
                str(img_path),
                "-i",
                str(audio_path),
                "-filter_complex",
                (
                    "[0:v]scale=1280:720:force_original_aspect_ratio=decrease,"
                    "pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#0b0b12[bg];"
                    "[1:a]showwaves=s=1160x140:mode=cline:colors=0x818cf8@0.9[waves];"
                    "[bg][waves]overlay=(W-w)/2:H-180:shortest=1[vout]"
                ),
                "-map",
                "[vout]",
                "-map",
                "1:a",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-shortest",
                str(out_mp4),
            ]
        else:
            cmd = [
                ffmpeg_path,
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "color=c=#0f1020:s=1280x720:r=25",
                "-i",
                str(audio_path),
                "-filter_complex",
                (
                    "[1:a]showwaves=s=1160x220:mode=cline:colors=0x818cf8|0xc084fc[waves];"
                    "[0:v][waves]overlay=(W-w)/2:(H-h)/2:shortest=1[vout]"
                ),
                "-map",
                "[vout]",
                "-map",
                "1:a",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-shortest",
                str(out_mp4),
            ]

        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180, check=False)
        if proc.returncode != 0 or not out_mp4.exists():
            raise RuntimeError(f"Video render failed: {proc.stderr.strip()}")
        return out_mp4.read_bytes()


def replace_video_audio(video_bytes: bytes, video_ext: str, dubbed_audio_bytes: bytes) -> bytes:
    """Mux dubbed MP3 audio back into an uploaded video file."""
    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    with tempfile.TemporaryDirectory(prefix="vox_dub_") as tmpdir:
        tmp = Path(tmpdir)
        vid_path = tmp / f"src.{video_ext.lstrip('.') or 'mp4'}"
        aud_path = tmp / "dub.mp3"
        out_path = tmp / "dubbed.mp4"
        vid_path.write_bytes(video_bytes)
        aud_path.write_bytes(dubbed_audio_bytes)

        cmd = [
            ffmpeg_path,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(vid_path),
            "-i",
            str(aud_path),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            str(out_path),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180, check=False)
        if proc.returncode != 0 or not out_path.exists():
            raise RuntimeError(f"Video dubbing mux failed: {proc.stderr.strip()}")
        return out_path.read_bytes()


def _parse_dimensions(aspect_ratio: str, resolution: str = "720p") -> tuple[int, int]:
    base = 1080 if resolution == "1080p" else 720
    if aspect_ratio == "9:16":
        return (base, int(round(base * 16 / 9))) if base == 720 else (1080, 1920)
    if aspect_ratio == "1:1":
        return (base, base)
    return (1920, 1080) if base == 1080 else (1280, 720)


def _hex_to_rgb(hex_color: str, fallback: tuple[int, int, int]) -> tuple[int, int, int]:
    cleaned = hex_color.strip().lstrip("#")
    if len(cleaned) == 6:
        try:
            return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))
        except ValueError:
            pass
    return fallback


def render_branded_image(
    prompt: str,
    aspect_ratio: str = "16:9",
    primary_hex: str = "#4f46e5",
    accent_hex: str = "#0f172a",
    brand_name: str = "",
    ref_image_bytes: bytes | None = None,
    logo_bytes: bytes | None = None,
) -> bytes:
    """Render a styled PNG visual card using Pillow, optional reference image, and Brand Kit."""
    import textwrap
    from PIL import Image, ImageDraw, ImageFont

    w, h = _parse_dimensions(aspect_ratio, "720p")
    c1 = _hex_to_rgb(accent_hex, (15, 23, 42))
    c2 = _hex_to_rgb(primary_hex, (79, 70, 229))

    # Build smooth diagonal gradient backdrop
    y_grid = np.linspace(0.0, 1.0, h)[:, None]
    x_grid = np.linspace(0.0, 1.0, w)[None, :]
    blend = np.clip(0.55 * x_grid + 0.45 * y_grid, 0.0, 1.0)
    grad = np.zeros((h, w, 3), dtype=np.uint8)
    for ch in range(3):
        grad[:, :, ch] = np.clip(c1[ch] * (1.0 - blend) + c2[ch] * blend, 0, 255).astype(np.uint8)

    canvas = Image.fromarray(grad, mode="RGB").convert("RGBA")

    if ref_image_bytes:
        try:
            ref = Image.open(io.BytesIO(ref_image_bytes)).convert("RGBA")
            ref_ratio = ref.width / max(1, ref.height)
            box_ratio = w / max(1, h)
            if ref_ratio > box_ratio:
                new_h = h
                new_w = int(round(h * ref_ratio))
            else:
                new_w = w
                new_h = int(round(w / ref_ratio))
            ref = ref.resize((new_w, new_h), Image.Resampling.LANCZOS)
            left = (new_w - w) // 2
            top = (new_h - h) // 2
            ref = ref.crop((left, top, left + w, top + h))
            overlay = Image.new("RGBA", (w, h), (9, 9, 14, 120))
            canvas = Image.alpha_composite(ref, overlay)
        except Exception:
            pass

    draw = ImageDraw.Draw(canvas)
    try:
        font_lg = ImageFont.truetype("arial.ttf", size=max(28, int(w * 0.035)))
        font_sm = ImageFont.truetype("arial.ttf", size=max(18, int(w * 0.02)))
    except Exception:
        font_lg = ImageFont.load_default()
        font_sm = ImageFont.load_default()

    if logo_bytes:
        try:
            logo = Image.open(io.BytesIO(logo_bytes)).convert("RGBA")
            logo.thumbnail((int(w * 0.14), int(h * 0.14)), Image.Resampling.LANCZOS)
            canvas.alpha_composite(logo, (48, 42))
        except Exception:
            pass
    elif brand_name:
        draw.rounded_rectangle([(48, 42), (48 + len(brand_name) * 15 + 32, 86)], radius=12, fill=(255, 255, 255, 35))
        draw.text((64, 52), brand_name, font=font_sm, fill=(255, 255, 255, 235))

    wrapped = textwrap.wrap(prompt.strip(), width=34)[:5]
    y_cursor = int(h * 0.36)
    for line in wrapped:
        draw.text((56, y_cursor), line, font=font_lg, fill=(255, 255, 255, 245))
        y_cursor += int(w * 0.048)

    out_buf = io.BytesIO()
    canvas.convert("RGB").save(out_buf, format="PNG")
    return out_buf.getvalue()


def render_motion_video(
    prompt: str,
    duration_sec: float = 5.0,
    aspect_ratio: str = "16:9",
    resolution: str = "720p",
    primary_hex: str = "#4f46e5",
    accent_hex: str = "#0f172a",
    brand_name: str = "",
    start_frame_bytes: bytes | None = None,
    end_frame_bytes: bytes | None = None,
    audio_bytes: bytes | None = None,
    audio_ext: str = "mp3",
) -> bytes:
    """Render an MP4 video from start/end frames or branded visual card + optional audio."""
    ffmpeg_path = _resolve_bin(settings.ffmpeg_bin)
    dur = max(2.0, min(15.0, float(duration_sec)))
    w, h = _parse_dimensions(aspect_ratio, resolution)

    start_png = (
        start_frame_bytes
        if start_frame_bytes
        else render_branded_image(
            prompt=prompt,
            aspect_ratio=aspect_ratio,
            primary_hex=primary_hex,
            accent_hex=accent_hex,
            brand_name=brand_name,
        )
    )

    with tempfile.TemporaryDirectory(prefix="vox_mvid_") as tmpdir:
        tmp = Path(tmpdir)
        f1 = tmp / "start.png"
        f1.write_bytes(start_png)
        out_mp4 = tmp / "video.mp4"

        inputs: list[str] = ["-loop", "1", "-t", str(dur), "-i", str(f1)]
        if end_frame_bytes:
            f2 = tmp / "end.png"
            f2.write_bytes(end_frame_bytes)
            inputs += ["-loop", "1", "-t", str(dur), "-i", str(f2)]
            half = max(0.8, dur / 2.0 - 0.5)
            v_filter = (
                f"[0:v]scale={w}:{h}:force_original_aspect_ratio=decrease,"
                f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=#0b0b12,setsar=1[v0];"
                f"[1:v]scale={w}:{h}:force_original_aspect_ratio=decrease,"
                f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=#0b0b12,setsar=1[v1];"
                f"[v0][v1]xfade=transition=fade:duration=1.0:offset={half:.2f}[vbase]"
            )
        else:
            v_filter = (
                f"[0:v]scale={w}:{h}:force_original_aspect_ratio=decrease,"
                f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=#0b0b12,setsar=1[vbase]"
            )

        if audio_bytes:
            aud_path = tmp / f"audio.{audio_ext.lstrip('.') or 'mp3'}"
            aud_path.write_bytes(audio_bytes)
            aud_idx = 2 if end_frame_bytes else 1
            inputs += ["-i", str(aud_path)]
            filter_complex = (
                f"{v_filter};"
                f"[{aud_idx}:a]showwaves=s={int(w * 0.85)}x110:mode=cline:colors=0x818cf8@0.9[waves];"
                f"[vbase][waves]overlay=(W-w)/2:H-140:shortest=1[vout]"
            )
            cmd = [
                ffmpeg_path, "-y", "-hide_banner", "-loglevel", "error",
                *inputs, "-filter_complex", filter_complex,
                "-map", "[vout]", "-map", f"{aud_idx}:a",
                "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "192k", "-t", str(dur), str(out_mp4),
            ]
        else:
            cmd = [
                ffmpeg_path, "-y", "-hide_banner", "-loglevel", "error",
                *inputs, "-filter_complex", f"{v_filter};[vbase]format=yuv420p[vout]",
                "-map", "[vout]", "-c:v", "libx264", "-preset", "veryfast",
                "-r", "25", "-t", str(dur), str(out_mp4),
            ]

        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180, check=False)
        if proc.returncode != 0 or not out_mp4.exists():
            raise RuntimeError(f"Motion video render failed: {proc.stderr.strip()}")
        return out_mp4.read_bytes()

