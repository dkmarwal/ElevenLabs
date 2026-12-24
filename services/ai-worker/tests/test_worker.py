import io
import math
import wave

import numpy as np
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


def _make_speech_like_wav(duration_sec: float = 10.5, sr: int = 16000) -> bytes:
    t = np.linspace(0.0, duration_sec, int(sr * duration_sec), endpoint=False)
    # Periodic speech bursts with pauses so SNR and silence ratio look realistic
    burst = (np.sin(2 * math.pi * 220 * t) + 0.5 * np.sin(2 * math.pi * 440 * t)) * 0.28
    envelope = (np.sin(2 * math.pi * 1.5 * t) > -0.35).astype(np.float32)
    samples = burst * envelope
    pcm = np.clip(samples * 32767, -32768, 32767).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


def test_health():
    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["ffmpeg"]["available"] is True


def test_synthesize_offline_mp3_and_wav():
    orig_provider = settings.tts_provider
    settings.tts_provider = "offline_synth"
    try:
        client = TestClient(app)
        resp = client.post(
            "/synthesize",
            headers={"x-worker-secret": settings.ai_worker_shared_secret},
            json={
                "text": "Hello from VoxStudio local speech engine.",
                "voice_id": "aria-en",
                "provider_voice": "aria-en",
                "language": "en",
                "format": "mp3",
                "speed": 1.0,
            },
        )
        assert resp.status_code == 200, resp.text
        payload = resp.json()
        assert payload["format"] == "mp3"
        assert payload["duration_ms"] > 200
        assert len(payload["waveform_peaks"]) == 64
        assert payload["byte_length"] > 500
    finally:
        settings.tts_provider = orig_provider


def test_voice_sample_analysis_and_clone():
    client = TestClient(app)
    good_wav = _make_speech_like_wav(10.5)
    resp = client.post(
        "/voices/analyze-sample",
        headers={"x-worker-secret": settings.ai_worker_shared_secret},
        files={"file": ("sample.wav", good_wav, "audio/wav")},
    )
    assert resp.status_code == 200, resp.text
    analysis = resp.json()
    assert analysis["valid"] is True
    assert analysis["duration_sec"] >= 10.0

    short_wav = _make_speech_like_wav(1.5)
    bad_resp = client.post(
        "/voices/analyze-sample",
        headers={"x-worker-secret": settings.ai_worker_shared_secret},
        files={"file": ("short.wav", short_wav, "audio/wav")},
    )
    assert bad_resp.status_code == 200
    assert bad_resp.json()["valid"] is False


def test_hindi_local_fallback_does_not_drop_devanagari():
    orig_provider = settings.tts_provider
    settings.tts_provider = "local_sapi"
    try:
        client = TestClient(app)
        resp = client.post(
            "/synthesize",
            headers={"x-worker-secret": settings.ai_worker_shared_secret},
            json={
                "text": "नमस्ते! VoxStudio के साथ आप अपनी हिंदी स्क्रिप्ट को कुछ ही सेकंड में स्पष्ट और प्राकृतिक ऑडियो में बदल सकते हैं।",
                "voice_id": "swara-hi",
                "provider_voice": "swara-hi",
                "language": "hi",
                "format": "mp3",
                "speed": 1.0,
                "emotion": "warm",
                "gender": "female",
            },
        )
        assert resp.status_code == 200, resp.text
        payload = resp.json()
        # Should not collapse to 1s by reading only 'VoxStudio' via English SAPI
        assert payload["duration_ms"] > 2500
    finally:
        settings.tts_provider = orig_provider


def test_append_voice_sample_merges_audio():
    import base64

    client = TestClient(app)
    sample1 = _make_speech_like_wav(6.0)
    sample2 = _make_speech_like_wav(6.0)
    resp = client.post(
        "/voices/append-sample",
        headers={"x-worker-secret": settings.ai_worker_shared_secret},
        data={
            "existing_sample_base64": base64.b64encode(sample1).decode("ascii"),
            "mode": "append",
        },
        files={"file": ("extra.wav", sample2, "audio/wav")},
    )
    assert resp.status_code == 200, resp.text
    payload = resp.json()
    assert payload["analysis"]["duration_sec"] >= 11.0
    assert len(payload["reference_wav_base64"]) > 1000


def test_long_script_text_chunker():
    from app.text_chunker import split_text_for_tts

    long_text = (
        "Abu Dhabi is about 140 kilometres from Dubai. " * 60
        + "नमस्ते दोस्तों! यह एक लंबा हिंदी परीक्षण है। " * 30
    )
    chunks = split_text_for_tts(long_text, max_chars=700)
    assert len(chunks) >= 5
    assert all(len(c) <= 700 for c in chunks)


def test_media_tools_sfx_music_isolator_mix_concat_and_video():
    import base64

    client = TestClient(app)
    headers = {"x-worker-secret": settings.ai_worker_shared_secret}

    sfx = client.post(
        "/tools/sound-effects",
        headers=headers,
        json={"prompt": "cinematic tension riser", "duration_sec": 2.0, "looping": False},
    )
    assert sfx.status_code == 200, sfx.text
    sfx_data = sfx.json()
    assert sfx_data["duration_ms"] >= 1000

    music = client.post(
        "/tools/music",
        headers=headers,
        json={"prompt": "Upbeat pop anthem", "duration_sec": 4.0, "bpm": 120},
    )
    assert music.status_code == 200, music.text
    music_data = music.json()
    assert music_data["duration_ms"] >= 3000

    wav = _make_speech_like_wav(2.5)
    iso = client.post(
        "/tools/voice-isolator",
        headers=headers,
        files={"file": ("noisy.wav", wav, "audio/wav")},
    )
    assert iso.status_code == 200, iso.text
    assert iso.json()["duration_ms"] >= 1500

    mixed = client.post(
        "/tools/mix",
        headers=headers,
        json={
            "tracks": [
                {"audio_base64": sfx_data["audio_base64"], "ext": "mp3", "volume": 1.0, "delay_sec": 0.0},
                {"audio_base64": music_data["audio_base64"], "ext": "mp3", "volume": 0.4, "delay_sec": 0.2},
            ],
            "output_format": "mp3",
        },
    )
    assert mixed.status_code == 200, mixed.text
    assert mixed.json()["duration_ms"] >= 3000

    concated = client.post(
        "/tools/concat",
        headers=headers,
        json={
            "clips": [
                {"audio_base64": sfx_data["audio_base64"], "ext": "mp3"},
                {"audio_base64": base64.b64encode(wav).decode("ascii"), "ext": "wav"},
            ],
            "output_format": "mp3",
            "gap_sec": 0.2,
        },
    )
    assert concated.status_code == 200, concated.text

    vid = client.post(
        "/tools/audiogram-video",
        headers=headers,
        data={"audio_base64": sfx_data["audio_base64"], "audio_ext": "mp3"},
    )
    assert vid.status_code == 200, vid.text
    assert vid.json()["byte_length"] > 2000

    img = client.post(
        "/tools/image-generate",
        headers=headers,
        data={"prompt": "Nitro Brand Launch Banner", "aspect_ratio": "16:9", "brand_name": "NITRO"},
    )
    assert img.status_code == 200, img.text
    assert img.json()["byte_length"] > 1000

    mvid = client.post(
        "/tools/video-generate",
        headers=headers,
        data={"prompt": "Animated Promo", "duration_sec": "2", "aspect_ratio": "16:9"},
    )
    assert mvid.status_code == 200, mvid.text
    assert mvid.json()["byte_length"] > 2000

    bgm_mix = client.post(
        "/tools/mix-bgm",
        headers=headers,
        json={
            "voice_base64": base64.b64encode(_make_speech_like_wav(3.0)).decode("ascii"),
            "voice_ext": "wav",
            "music_prompt": "धीरे-धीरे Emotional और Inspirational Cinematic Music शुरू करें।",
            "fade_in": True,
            "bgm_volume": 0.22,
            "output_format": "mp3",
        },
    )
    assert bgm_mix.status_code == 200, bgm_mix.text
    bgm_payload = bgm_mix.json()
    assert bgm_payload["format"] == "mp3"
    assert bgm_payload["duration_ms"] >= 4500
    assert len(bgm_payload["waveform_peaks"]) == 64
