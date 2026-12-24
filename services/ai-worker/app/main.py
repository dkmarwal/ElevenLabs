from __future__ import annotations

import base64
import hmac
from typing import Literal

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .audio_utils import (
    analyze_voice_sample,
    check_ffmpeg_available,
    merge_voice_samples,
    normalize_and_transcode,
)
from .config import settings
from .media_tools import (
    concat_audio_clips,
    generate_music_track,
    generate_sound_effect,
    isolate_voice,
    mix_audio_tracks,
    mix_voice_with_bgm,
    render_audiogram_video,
    render_branded_image,
    render_motion_video,
    replace_video_audio,
    transcribe_audio,
    translate_text,
)
from .providers.base import SynthesisRequest
from .providers.hybrid import HybridTTSProvider

app = FastAPI(title="VoxStudio AI Worker", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

hybrid_provider = HybridTTSProvider()


def _verify_worker_secret(x_worker_secret: str | None) -> None:
    expected = settings.ai_worker_shared_secret
    if not expected:
        return
    if not x_worker_secret or not hmac.compare_digest(x_worker_secret, expected):
        raise HTTPException(status_code=401, detail="Invalid worker secret")


def _pick_base_provider_voice(language: str, gender: str) -> str:
    if language.lower().startswith("hi"):
        return "madhur-hi" if gender == "male" else "swara-hi"
    if language.lower() == "en-in":
        return "prabhat-in" if gender == "male" else "neerja-in"
    return "andrew-en" if gender == "male" else "aria-en"


class SynthesizeBody(BaseModel):
    text: str = Field(..., min_length=1, max_length=50000)
    voice_id: str = Field(default="aria-en")
    provider_voice: str = Field(default="aria-en")
    language: str = Field(default="en")
    format: Literal["mp3", "wav"] = "mp3"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    stability: float = Field(default=0.5, ge=0.0, le=1.0)
    similarity: float = Field(default=0.75, ge=0.0, le=1.0)
    style: float = Field(default=0.2, ge=0.0, le=1.0)
    emotion: str = Field(default="neutral")
    gender: str = Field(default="female")
    sample_audio_base64: str | None = Field(default=None)


@app.get("/health")
async def health():
    ffmpeg_ok, ffmpeg_info = check_ffmpeg_available()
    return {
        "status": "ok" if ffmpeg_ok else "degraded",
        "tts_provider": settings.tts_provider,
        "ffmpeg": {"available": ffmpeg_ok, "version": ffmpeg_info},
    }


@app.post("/synthesize")
async def synthesize(
    body: SynthesizeBody,
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)

    sample_bytes = base64.b64decode(body.sample_audio_base64) if body.sample_audio_base64 else None
    effective_provider_voice = (
        _pick_base_provider_voice(body.language, body.gender)
        if sample_bytes
        else body.provider_voice
    )

    raw = await hybrid_provider.synthesize(
        SynthesisRequest(
            text=body.text,
            voice_id=body.voice_id,
            provider_voice=effective_provider_voice,
            language=body.language,
            speed=body.speed,
            stability=body.stability,
            similarity=body.similarity,
            style=body.style,
            emotion=body.emotion,
            gender=body.gender,
            sample_audio_bytes=sample_bytes,
        )
    )

    processed = normalize_and_transcode(
        raw_bytes=raw.audio_bytes,
        input_ext=raw.audio_ext,
        output_format=body.format,
        speed=1.0 if raw.provider_name in {"edge_tts", "external_api", "xtts_v2"} else body.speed,
    )

    return {
        "audio_base64": base64.b64encode(processed.audio_bytes).decode("ascii"),
        "content_type": processed.content_type,
        "format": processed.format,
        "duration_ms": processed.duration_ms,
        "sample_rate": processed.sample_rate,
        "waveform_peaks": processed.waveform_peaks,
        "provider_used": raw.provider_name,
        "byte_length": len(processed.audio_bytes),
    }


@app.post("/voices/analyze-sample")
async def analyze_sample_endpoint(
    file: UploadFile = File(...),
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    data = await file.read()
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Sample file exceeds 25 MB limit")

    analysis = analyze_voice_sample(data, file.filename or "sample.wav")
    return {
        "valid": analysis.valid,
        "quality_score": analysis.quality_score,
        "duration_sec": analysis.duration_sec,
        "rms_db": analysis.rms_db,
        "peak_db": analysis.peak_db,
        "snr_db": analysis.snr_db,
        "clipping_ratio": analysis.clipping_ratio,
        "silence_ratio": analysis.silence_ratio,
        "issues": analysis.issues,
        "summary": analysis.summary,
    }


@app.post("/voices/clone")
async def clone_voice_endpoint(
    file: UploadFile = File(...),
    name: str = Form(...),
    language: str = Form("en"),
    gender: str = Form("female"),
    consent_accepted: bool = Form(False),
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    if not consent_accepted:
        raise HTTPException(status_code=400, detail="Explicit voice owner consent verification is required.")

    data = await file.read()
    analysis = analyze_voice_sample(data, file.filename or "sample.wav")
    if not analysis.valid:
        raise HTTPException(
            status_code=422,
            detail={
                "message": analysis.summary,
                "issues": analysis.issues,
                "quality_score": analysis.quality_score,
            },
        )

    ext = (file.filename or "sample.wav").rsplit(".", 1)[-1]
    normalized = normalize_and_transcode(data, input_ext=ext, output_format="wav", speed=1.0)
    provider_voice = _pick_base_provider_voice(language, gender)

    return {
        "cloned": True,
        "name": name.strip(),
        "provider_voice": provider_voice,
        "reference_wav_base64": base64.b64encode(normalized.audio_bytes).decode("ascii"),
        "duration_ms": normalized.duration_ms,
        "waveform_peaks": normalized.waveform_peaks,
        "analysis": {
            "quality_score": analysis.quality_score,
            "duration_sec": analysis.duration_sec,
            "snr_db": analysis.snr_db,
            "rms_db": analysis.rms_db,
            "summary": analysis.summary,
        },
    }


@app.post("/voices/append-sample")
async def append_voice_sample_endpoint(
    file: UploadFile = File(...),
    existing_sample_base64: str = Form(""),
    mode: Literal["append", "replace"] = Form("append"),
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    new_data = await file.read()
    if len(new_data) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Sample file exceeds 25 MB limit")

    analysis = analyze_voice_sample(new_data, file.filename or "sample.wav")
    if not analysis.valid:
        raise HTTPException(
            status_code=422,
            detail={
                "message": analysis.summary,
                "issues": analysis.issues,
                "quality_score": analysis.quality_score,
            },
        )

    ext = (file.filename or "sample.wav").rsplit(".", 1)[-1]
    if mode == "append" and existing_sample_base64.strip():
        existing_bytes = base64.b64decode(existing_sample_base64)
        merged_wav = merge_voice_samples(existing_bytes, new_data, new_ext=ext)
        merged_analysis = analyze_voice_sample(merged_wav, "merged.wav")
    else:
        normalized = normalize_and_transcode(new_data, input_ext=ext, output_format="wav", speed=1.0)
        merged_wav = normalized.audio_bytes
        merged_analysis = analysis

    return {
        "reference_wav_base64": base64.b64encode(merged_wav).decode("ascii"),
        "analysis": {
            "quality_score": merged_analysis.quality_score,
            "duration_sec": merged_analysis.duration_sec,
            "snr_db": merged_analysis.snr_db,
            "rms_db": merged_analysis.rms_db,
            "summary": merged_analysis.summary,
        },
    }


class SfxBody(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=500)
    duration_sec: float = Field(default=4.0, ge=1.0, le=15.0)
    looping: bool = False


@app.post("/tools/sound-effects")
async def sound_effects_endpoint(
    body: SfxBody,
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    out = generate_sound_effect(body.prompt, duration_sec=body.duration_sec, looping=body.looping)
    return {
        "audio_base64": base64.b64encode(out.audio_bytes).decode("ascii"),
        "content_type": out.content_type,
        "format": out.format,
        "duration_ms": out.duration_ms,
        "waveform_peaks": out.waveform_peaks,
    }


class MusicBody(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=600)
    duration_sec: float = Field(default=16.0, ge=4.0, le=45.0)
    bpm: int = Field(default=120, ge=65, le=170)


@app.post("/tools/music")
async def music_endpoint(
    body: MusicBody,
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    out = generate_music_track(body.prompt, duration_sec=body.duration_sec, bpm=body.bpm)
    return {
        "audio_base64": base64.b64encode(out.audio_bytes).decode("ascii"),
        "content_type": out.content_type,
        "format": out.format,
        "duration_ms": out.duration_ms,
        "waveform_peaks": out.waveform_peaks,
    }


@app.post("/tools/voice-isolator")
async def voice_isolator_endpoint(
    file: UploadFile = File(...),
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    data = await file.read()
    if len(data) > 50 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File exceeds 50 MB limit")
    out = isolate_voice(data, file.filename or "audio.wav")
    return {
        "audio_base64": base64.b64encode(out.audio_bytes).decode("ascii"),
        "content_type": out.content_type,
        "format": out.format,
        "duration_ms": out.duration_ms,
        "waveform_peaks": out.waveform_peaks,
    }


@app.post("/tools/speech-to-text")
async def stt_endpoint(
    file: UploadFile = File(...),
    language: str = Form("auto"),
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    data = await file.read()
    if len(data) > 50 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File exceeds 50 MB limit")
    result = transcribe_audio(data, file.filename or "audio.wav", language=language)
    return result


@app.post("/tools/voice-changer")
async def voice_changer_endpoint(
    file: UploadFile = File(...),
    voice_id: str = Form("aria-en"),
    provider_voice: str = Form("aria-en"),
    language: str = Form("auto"),
    gender: str = Form("female"),
    sample_audio_base64: str = Form(""),
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    data = await file.read()
    stt = transcribe_audio(data, file.filename or "input.wav", language=language)
    transcript = stt.get("text", "").strip()
    if not transcript:
        raise HTTPException(status_code=422, detail="No speech detected in the uploaded audio.")

    eff_lang = stt.get("language") or "en" if language == "auto" else language
    sample_bytes = base64.b64decode(sample_audio_base64) if sample_audio_base64.strip() else None
    raw = await hybrid_provider.synthesize(
        SynthesisRequest(
            text=transcript,
            voice_id=voice_id,
            provider_voice=provider_voice,
            language=eff_lang,
            gender=gender,
            sample_audio_bytes=sample_bytes,
        )
    )
    out = normalize_and_transcode(raw.audio_bytes, input_ext=raw.audio_ext, output_format="mp3", speed=1.0)
    return {
        "transcript": transcript,
        "detected_language": stt.get("language"),
        "provider_used": raw.provider_name,
        "audio_base64": base64.b64encode(out.audio_bytes).decode("ascii"),
        "content_type": out.content_type,
        "format": out.format,
        "duration_ms": out.duration_ms,
        "waveform_peaks": out.waveform_peaks,
    }


@app.post("/tools/dubbing")
async def dubbing_endpoint(
    file: UploadFile = File(...),
    target_language: str = Form("hi"),
    voice_id: str = Form("swara-hi"),
    provider_voice: str = Form("swara-hi"),
    gender: str = Form("female"),
    sample_audio_base64: str = Form(""),
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    data = await file.read()
    filename = file.filename or "source.mp3"
    ext = filename.rsplit(".", 1)[-1].lower()
    is_video = ext in {"mp4", "mov", "webm", "mkv"}

    stt = transcribe_audio(data, filename, language="auto")
    source_text = stt.get("text", "").strip()
    if not source_text:
        raise HTTPException(status_code=422, detail="Could not detect speech in source media.")

    translated = translate_text(source_text, target_language)
    sample_bytes = base64.b64decode(sample_audio_base64) if sample_audio_base64.strip() else None

    raw = await hybrid_provider.synthesize(
        SynthesisRequest(
            text=translated,
            voice_id=voice_id,
            provider_voice=provider_voice,
            language=target_language,
            gender=gender,
            sample_audio_bytes=sample_bytes,
        )
    )
    audio_out = normalize_and_transcode(raw.audio_bytes, input_ext=raw.audio_ext, output_format="mp3", speed=1.0)

    video_base64 = None
    if is_video:
        try:
            dubbed_mp4 = replace_video_audio(data, ext, audio_out.audio_bytes)
            video_base64 = base64.b64encode(dubbed_mp4).decode("ascii")
        except Exception:
            video_base64 = None

    return {
        "source_language": stt.get("language"),
        "target_language": target_language,
        "source_text": source_text,
        "translated_text": translated,
        "provider_used": raw.provider_name,
        "audio_base64": base64.b64encode(audio_out.audio_bytes).decode("ascii"),
        "video_base64": video_base64,
        "duration_ms": audio_out.duration_ms,
        "waveform_peaks": audio_out.waveform_peaks,
    }


class ConcatClipItem(BaseModel):
    audio_base64: str
    ext: str = "mp3"


class ConcatBody(BaseModel):
    clips: list[ConcatClipItem]
    output_format: Literal["mp3", "wav"] = "mp3"
    gap_sec: float = Field(default=0.25, ge=0.0, le=2.0)


@app.post("/tools/concat")
async def concat_endpoint(
    body: ConcatBody,
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    raw_clips = [(base64.b64decode(c.audio_base64), c.ext) for c in body.clips]
    out = concat_audio_clips(raw_clips, output_format=body.output_format, gap_sec=body.gap_sec)
    return {
        "audio_base64": base64.b64encode(out.audio_bytes).decode("ascii"),
        "content_type": out.content_type,
        "format": out.format,
        "duration_ms": out.duration_ms,
        "waveform_peaks": out.waveform_peaks,
    }


class MixTrackItem(BaseModel):
    audio_base64: str
    ext: str = "mp3"
    volume: float = Field(default=1.0, ge=0.05, le=2.0)
    delay_sec: float = Field(default=0.0, ge=0.0, le=60.0)


class MixBody(BaseModel):
    tracks: list[MixTrackItem]
    output_format: Literal["mp3", "wav"] = "mp3"


@app.post("/tools/mix")
async def mix_endpoint(
    body: MixBody,
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    raw_tracks = [
        (base64.b64decode(t.audio_base64), t.ext, t.volume, t.delay_sec)
        for t in body.tracks
    ]
    out = mix_audio_tracks(raw_tracks, output_format=body.output_format)
    return {
        "audio_base64": base64.b64encode(out.audio_bytes).decode("ascii"),
        "content_type": out.content_type,
        "format": out.format,
        "duration_ms": out.duration_ms,
        "waveform_peaks": out.waveform_peaks,
    }


class MixBgmBody(BaseModel):
    voice_base64: str
    voice_ext: str = "mp3"
    music_prompt: str = "Emotional inspirational cinematic background music"
    fade_in: bool = True
    bgm_volume: float = Field(default=0.20, ge=0.06, le=0.55)
    output_format: Literal["mp3", "wav"] = "mp3"


@app.post("/tools/mix-bgm")
async def mix_bgm_endpoint(
    body: MixBgmBody,
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    out = mix_voice_with_bgm(
        voice_bytes=base64.b64decode(body.voice_base64),
        voice_ext=body.voice_ext,
        music_prompt=body.music_prompt,
        fade_in=body.fade_in,
        bgm_volume=body.bgm_volume,
        output_format=body.output_format,
    )
    return {
        "audio_base64": base64.b64encode(out.audio_bytes).decode("ascii"),
        "content_type": out.content_type,
        "format": out.format,
        "duration_ms": out.duration_ms,
        "waveform_peaks": out.waveform_peaks,
    }


@app.post("/tools/audiogram-video")
async def audiogram_video_endpoint(
    audio_base64: str = Form(...),
    audio_ext: str = Form("mp3"),
    image: UploadFile | None = File(default=None),
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    aud_bytes = base64.b64decode(audio_base64)
    img_bytes = await image.read() if image is not None else None
    img_ext = (image.filename or "bg.png").rsplit(".", 1)[-1] if image is not None else "png"
    mp4_bytes = render_audiogram_video(aud_bytes, audio_ext=audio_ext, image_bytes=img_bytes, image_ext=img_ext)
    return {
        "video_base64": base64.b64encode(mp4_bytes).decode("ascii"),
        "content_type": "video/mp4",
        "byte_length": len(mp4_bytes),
    }


@app.post("/tools/image-generate")
async def image_generate_endpoint(
    prompt: str = Form(...),
    aspect_ratio: str = Form("16:9"),
    primary_hex: str = Form("#4f46e5"),
    accent_hex: str = Form("#0f172a"),
    brand_name: str = Form(""),
    ref_image: UploadFile | None = File(default=None),
    logo: UploadFile | None = File(default=None),
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    ref_bytes = await ref_image.read() if ref_image else None
    logo_bytes = await logo.read() if logo else None
    png_bytes = render_branded_image(
        prompt=prompt,
        aspect_ratio=aspect_ratio,
        primary_hex=primary_hex,
        accent_hex=accent_hex,
        brand_name=brand_name,
        ref_image_bytes=ref_bytes,
        logo_bytes=logo_bytes,
    )
    return {
        "image_base64": base64.b64encode(png_bytes).decode("ascii"),
        "content_type": "image/png",
        "byte_length": len(png_bytes),
    }


@app.post("/tools/video-generate")
async def video_generate_endpoint(
    prompt: str = Form(...),
    duration_sec: float = Form(5.0),
    aspect_ratio: str = Form("16:9"),
    resolution: str = Form("720p"),
    primary_hex: str = Form("#4f46e5"),
    accent_hex: str = Form("#0f172a"),
    brand_name: str = Form(""),
    start_frame: UploadFile | None = File(default=None),
    end_frame: UploadFile | None = File(default=None),
    audio: UploadFile | None = File(default=None),
    audio_base64: str = Form(""),
    x_worker_secret: str | None = Header(default=None),
):
    _verify_worker_secret(x_worker_secret)
    sf_bytes = await start_frame.read() if start_frame else None
    ef_bytes = await end_frame.read() if end_frame else None
    aud_bytes = await audio.read() if audio else (base64.b64decode(audio_base64) if audio_base64.strip() else None)
    aud_ext = (audio.filename or "audio.mp3").rsplit(".", 1)[-1] if audio else "mp3"
    mp4_bytes = render_motion_video(
        prompt=prompt,
        duration_sec=duration_sec,
        aspect_ratio=aspect_ratio,
        resolution=resolution,
        primary_hex=primary_hex,
        accent_hex=accent_hex,
        brand_name=brand_name,
        start_frame_bytes=sf_bytes,
        end_frame_bytes=ef_bytes,
        audio_bytes=aud_bytes,
        audio_ext=aud_ext,
    )
    return {
        "video_base64": base64.b64encode(mp4_bytes).decode("ascii"),
        "content_type": "video/mp4",
        "byte_length": len(mp4_bytes),
    }
