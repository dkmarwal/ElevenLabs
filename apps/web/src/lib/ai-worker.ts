export interface WorkerSynthesizeInput {
  text: string;
  voiceId: string;
  providerVoice: string;
  language: string;
  format: "mp3" | "wav";
  speed: number;
  stability: number;
  similarity: number;
  style: number;
  emotion: string;
  gender: string;
  sampleAudioBase64?: string | null;
}

export interface WorkerSynthesizeResult {
  audioBuffer: Buffer;
  contentType: string;
  format: "mp3" | "wav";
  durationMs: number;
  sampleRate: number;
  waveformPeaks: number[];
  providerUsed: string;
}

function getWorkerBaseUrl(): string {
  return (process.env.AI_WORKER_URL || "http://127.0.0.1:8001").replace(/\/+$/, "");
}

function getWorkerSecret(): string {
  return process.env.AI_WORKER_SHARED_SECRET || "dev_worker_secret";
}

export async function synthesizeWithWorker(
  input: WorkerSynthesizeInput
): Promise<WorkerSynthesizeResult> {
  const resp = await fetch(`${getWorkerBaseUrl()}/synthesize`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-worker-secret": getWorkerSecret(),
    },
    signal: AbortSignal.timeout(300000),
    body: JSON.stringify({
      text: input.text,
      voice_id: input.voiceId,
      provider_voice: input.providerVoice,
      language: input.language,
      format: input.format,
      speed: input.speed,
      stability: input.stability,
      similarity: input.similarity,
      style: input.style,
      emotion: input.emotion,
      gender: input.gender,
      sample_audio_base64: input.sampleAudioBase64 ?? null,
    }),
  });

  if (!resp.ok) {
    const detail = await resp.text();
    throw new Error(`AI worker synthesis error (${resp.status}): ${detail}`);
  }

  const data = (await resp.json()) as {
    audio_base64: string;
    content_type: string;
    format: "mp3" | "wav";
    duration_ms: number;
    sample_rate: number;
    waveform_peaks: number[];
    provider_used: string;
  };

  return {
    audioBuffer: Buffer.from(data.audio_base64, "base64"),
    contentType: data.content_type,
    format: data.format,
    durationMs: data.duration_ms,
    sampleRate: data.sample_rate,
    waveformPeaks: data.waveform_peaks,
    providerUsed: data.provider_used,
  };
}

export async function analyzeSampleWithWorker(file: File) {
  const form = new FormData();
  form.append("file", file, file.name || "sample.wav");

  const resp = await fetch(`${getWorkerBaseUrl()}/voices/analyze-sample`, {
    method: "POST",
    headers: {
      "x-worker-secret": getWorkerSecret(),
    },
    body: form,
  });

  if (!resp.ok) {
    const detail = await resp.text();
    throw new Error(`Sample analysis error (${resp.status}): ${detail}`);
  }

  return (await resp.json()) as {
    valid: boolean;
    quality_score: number;
    duration_sec: number;
    rms_db: number;
    peak_db: number;
    snr_db: number;
    clipping_ratio: number;
    silence_ratio: number;
    issues: string[];
    summary: string;
  };
}

export async function cloneVoiceWithWorker(input: {
  file: File;
  name: string;
  language: string;
  gender: string;
  consentAccepted: boolean;
}) {
  const form = new FormData();
  form.append("file", input.file, input.file.name || "sample.wav");
  form.append("name", input.name);
  form.append("language", input.language);
  form.append("gender", input.gender);
  form.append("consent_accepted", String(input.consentAccepted));

  const resp = await fetch(`${getWorkerBaseUrl()}/voices/clone`, {
    method: "POST",
    headers: {
      "x-worker-secret": getWorkerSecret(),
    },
    body: form,
  });

  const payload = await resp.json();
  if (!resp.ok) {
    const errMsg =
      typeof payload?.detail === "string"
        ? payload.detail
        : payload?.detail?.message || "Voice cloning validation failed";
    throw new Error(errMsg);
  }

  return payload as {
    cloned: boolean;
    name: string;
    provider_voice: string;
    reference_wav_base64: string;
    duration_ms: number;
    waveform_peaks: number[];
    analysis: {
      quality_score: number;
      duration_sec: number;
      snr_db: number;
      rms_db: number;
      summary: string;
    };
  };
}

export async function appendSampleWithWorker(input: {
  file: File;
  existingSampleBase64: string;
  mode: "append" | "replace";
}) {
  const form = new FormData();
  form.append("file", input.file, input.file.name || "sample.wav");
  form.append("existing_sample_base64", input.existingSampleBase64);
  form.append("mode", input.mode);

  const resp = await fetch(`${getWorkerBaseUrl()}/voices/append-sample`, {
    method: "POST",
    headers: {
      "x-worker-secret": getWorkerSecret(),
    },
    body: form,
  });

  const payload = await resp.json();
  if (!resp.ok) {
    const errMsg =
      typeof payload?.detail === "string"
        ? payload.detail
        : payload?.detail?.message || "Failed to update voice sample";
    throw new Error(errMsg);
  }

  return payload as {
    reference_wav_base64: string;
    analysis: {
      quality_score: number;
      duration_sec: number;
      snr_db: number;
      rms_db: number;
      summary: string;
    };
  };
}

export async function checkWorkerHealth() {
  try {
    const resp = await fetch(`${getWorkerBaseUrl()}/health`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) return { ok: false };
    return { ok: true, ...(await resp.json()) };
  } catch {
    return { ok: false };
  }
}

async function parseWorkerResponse<T>(resp: Response): Promise<T> {
  const raw = await resp.text();
  let payload: Record<string, unknown> | null = null;
  try {
    payload = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    payload = null;
  }
  if (!resp.ok) {
    const detail = payload?.detail
      ? typeof payload.detail === "string"
        ? payload.detail
        : JSON.stringify(payload.detail)
      : raw || `Worker error (${resp.status})`;
    throw new Error(detail);
  }
  if (!payload) {
    throw new Error(`Invalid worker JSON response: ${raw.slice(0, 120)}`);
  }
  return payload as T;
}

export async function callWorkerJson<T>(path: string, body: unknown, timeoutMs = 180000): Promise<T> {
  const resp = await fetch(`${getWorkerBaseUrl()}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-worker-secret": getWorkerSecret(),
    },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify(body),
  });
  return parseWorkerResponse<T>(resp);
}

export async function callWorkerForm<T>(path: string, formData: FormData, timeoutMs = 180000): Promise<T> {
  const resp = await fetch(`${getWorkerBaseUrl()}${path}`, {
    method: "POST",
    headers: {
      "x-worker-secret": getWorkerSecret(),
    },
    signal: AbortSignal.timeout(timeoutMs),
    body: formData,
  });
  return parseWorkerResponse<T>(resp);
}
