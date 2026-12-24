# VoxStudio — Local-First AI Voice Platform (Phase 1)

An ElevenLabs-style AI speech synthesis, voice library, instant voice cloning, credit metering, and developer API platform.

## Architecture

- **`apps/web`**: Next.js (App Router, TypeScript, Tailwind CSS) — marketing landing page with live TTS playground, Studio dashboard (Speech, Voices, History, API Keys, Billing), auth & credit ledger, and `/v1/text-to-speech/{voiceId}` REST API.
- **`services/ai-worker`**: Python FastAPI microservice — Hybrid TTS provider adapter (External API / Neural Edge TTS / Local SAPI / Offline CPU fallback), FFmpeg loudness normalization (`-16 LUFS`), MP3/WAV transcoding, waveform peak extraction, and voice-sample quality validation.
- **`docker-compose.yml`**: PostgreSQL 16, Redis 7, and MinIO S3-compatible object storage.

## Quick Start (Zero-Docker Local Mode)

The workspace works out of the box with embedded PGlite PostgreSQL + local disk audio storage, or with Docker Compose for full PostgreSQL + Redis + MinIO.

### 1. Start the Python AI Worker

```powershell
cd services/ai-worker
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```

### 2. Start the Next.js Web App & API

```powershell
cd apps/web
npm.cmd run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Docker Infrastructure (Optional / Recommended for Full Parity)

Start PostgreSQL, Redis, and MinIO:

```powershell
docker compose up -d
```

Then update `apps/web/.env.local` to point `DATABASE_URL` at `postgresql://voxstudio:voxstudio_dev_password@localhost:5432/voxstudio` and `STORAGE_DRIVER=s3`.
