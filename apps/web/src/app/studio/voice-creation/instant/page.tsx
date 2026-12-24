"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronRight,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { MicCaptureButton } from "@/components/MicCaptureButton";

interface QueuedSample {
  id: string;
  file: File;
  previewUrl: string;
  analyzing: boolean;
  valid: boolean;
  durationSec: number;
  snrDb: number;
  qualityScore: number;
  summary: string;
}

export default function InstantVoiceClonePage() {
  const router = useRouter();
  const [customCount, setCustomCount] = useState(0);
  const [samples, setSamples] = useState<QueuedSample[]>([]);
  const [dragOver, setDragOver] = useState(false);

  const [name, setName] = useState("");
  const [language, setLanguage] = useState("multilingual");
  const [gender, setGender] = useState("male");
  const [useCase, setUseCase] = useState("conversational");
  const [description, setDescription] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/voices?scope=custom", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setCustomCount((d.voices || []).length))
      .catch(() => {});
  }, []);

  const addAndAnalyzeFiles = async (fileList: FileList | File[]) => {
    setError(null);
    const files = Array.from(fileList).filter((f) => f.size > 0);
    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) {
        setError(`${file.name} exceeds the 10 MB per-file limit.`);
        continue;
      }

      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const previewUrl = URL.createObjectURL(file);

      setSamples((prev) => [
        ...prev,
        {
          id,
          file,
          previewUrl,
          analyzing: true,
          valid: false,
          durationSec: 0,
          snrDb: 0,
          qualityScore: 0,
          summary: "Analyzing audio...",
        },
      ]);

      try {
        const form = new FormData();
        form.append("action", "analyze");
        form.append("file", file);
        const resp = await fetch("/api/voices/clone", { method: "POST", body: form });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || "Analysis failed");

        const a = data.analysis;
        setSamples((prev) =>
          prev.map((s) =>
            s.id === id
              ? {
                  ...s,
                  analyzing: false,
                  valid: Boolean(a.valid),
                  durationSec: Number(a.duration_sec || 0),
                  snrDb: Number(a.snr_db || 0),
                  qualityScore: Number(a.quality_score || 0),
                  summary: a.summary || "",
                }
              : s
          )
        );
      } catch (err) {
        setSamples((prev) =>
          prev.map((s) =>
            s.id === id
              ? {
                  ...s,
                  analyzing: false,
                  valid: false,
                  summary: err instanceof Error ? err.message : "Could not analyze clip",
                }
              : s
          )
        );
      }
    }
  };

  const removeSample = (id: string) => {
    setSamples((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((s) => s.id !== id);
    });
  };

  const totalDurationSec = useMemo(
    () => samples.reduce((acc, s) => acc + (s.valid ? s.durationSec : 0), 0),
    [samples]
  );

  // Arc gauge progress: 0..180s (3 min) mapped across 24 arc dots
  const gaugeDots = 24;
  const fillRatio = Math.min(1, totalDurationSec / 180);
  const filledDots = Math.round(fillRatio * gaugeDots);
  const hasMinimum = totalDurationSec >= 5 && samples.some((s) => s.valid);

  const handleCreateVoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const validSamples = samples.filter((s) => s.valid);
    if (validSamples.length === 0) return;

    setCreating(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("action", "clone");
      for (const s of validSamples) {
        form.append("files", s.file);
      }
      form.append("name", name.trim());
      form.append("description", description.trim());
      form.append("language", language);
      form.append("gender", gender);
      form.append("useCase", useCase);
      form.append("consentAccepted", String(consentAccepted));

      const resp = await fetch("/api/voices/clone", { method: "POST", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Voice cloning failed");

      router.push(`/studio?voiceId=${encodeURIComponent(data.voice.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create cloned voice");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header & Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-1.5 text-xs text-zinc-400">
            <Link href="/studio/voice-creation" className="hover:text-white">
              Voice Creation
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="text-zinc-200">Instant Voice Clone</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Instant Voice Cloning</h1>
        </div>

        <div className="rounded-full border border-white/10 bg-[#111116] px-3.5 py-1.5 text-xs font-medium text-zinc-300">
          {customCount} / 30 created
        </div>
      </div>

      {/* Main Two-Column Cloning Card */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Upload / Record Samples */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#111116] p-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (e.dataTransfer.files?.length) addAndAnalyzeFiles(e.dataTransfer.files);
            }}
            className={`flex min-h-[230px] flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center transition ${
              dragOver
                ? "border-indigo-400 bg-indigo-500/10"
                : "border-white/15 bg-[#09090d]"
            }`}
          >
            <Upload className="mb-3 h-7 w-7 text-indigo-400" />
            <p className="text-sm font-medium text-white">Upload audio files or record audio</p>
            <p className="mt-1 text-xs text-zinc-500">
              Max 10MB per file • WAV, MP3, M4A, or WebM • Add multiple Hindi/English clips
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/10">
              <Upload className="h-4 w-4 text-indigo-400" />
              <span>Upload files</span>
              <input
                type="file"
                accept="audio/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) addAndAnalyzeFiles(e.target.files);
                }}
              />
            </label>

            <div className="flex justify-center [&>button]:w-full [&>button]:justify-center [&>button]:py-2.5">
              <MicCaptureButton
                label="Record audio"
                onCaptured={(f) => addAndAnalyzeFiles([f])}
                onError={(m) => setError(m)}
              />
            </div>
          </div>

          {/* Queued Clips */}
          {samples.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-white/10 pt-4">
              <div className="text-xs font-semibold text-zinc-400">
                Queued Samples ({samples.length})
              </div>
              {samples.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#09090d] p-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium text-white">{s.file.name}</span>
                      {s.analyzing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                      ) : s.valid ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          {s.durationSec}s • {s.snrDb} dB SNR
                        </span>
                      ) : (
                        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">
                          {s.summary}
                        </span>
                      )}
                    </div>
                    <audio controls src={s.previewUrl} className="mt-2 h-7 w-full" />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeSample(s.id)}
                    className="rounded p-1 text-zinc-500 hover:text-rose-300"
                    title="Remove clip"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Duration Gauge + Voice Metadata */}
        <form
          onSubmit={handleCreateVoice}
          className="flex flex-col justify-between space-y-5 rounded-2xl border border-white/10 bg-[#111116] p-6"
        >
          {/* Semicircle Arc Gauge */}
          <div className="flex flex-col items-center">
            <div className="relative flex h-36 w-64 items-end justify-center">
              <svg viewBox="0 0 220 125" className="h-full w-full">
                {Array.from({ length: gaugeDots }).map((_, i) => {
                  const angle = Math.PI - (i / (gaugeDots - 1)) * Math.PI;
                  const cx = 110 + Math.cos(angle) * 86;
                  const cy = 108 - Math.sin(angle) * 86;
                  const active = i < filledDots;
                  return (
                    <circle
                      key={i}
                      cx={cx}
                      cy={cy}
                      r={3.2}
                      fill={active ? "#34d399" : "#3f3f46"}
                    />
                  );
                })}
              </svg>
              <div className="absolute bottom-3 flex h-20 w-20 flex-col items-center justify-center rounded-full bg-gradient-to-br from-emerald-400/80 via-teal-500/80 to-indigo-600/80 shadow-lg shadow-teal-500/20">
                <Sparkles className="h-5 w-5 text-white" />
                <span className="mt-0.5 text-xs font-bold tabular-nums text-white">
                  {totalDurationSec.toFixed(0)}s
                </span>
              </div>
            </div>

            <div className="mt-1 flex w-56 justify-between text-[11px] text-zinc-400">
              <span>Min: 10 sec</span>
              <span>Best: 3 min</span>
            </div>
            <p className="mt-2 text-center text-xs text-zinc-400">
              For best quality of the cloned voice, provide up to 3 minutes of clean samples.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Voice Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Deepak Studio"
                className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="multilingual">Multilingual (English + Hindi)</option>
                <option value="hi">Hindi</option>
                <option value="en-in">English (India)</option>
                <option value="en">English</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Gender</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Use Case</label>
              <select
                value={useCase}
                onChange={(e) => setUseCase(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="conversational">Conversational</option>
                <option value="narration">Narration</option>
                <option value="explainer">Explainer</option>
                <option value="audiobook">Audiobook</option>
              </select>
            </div>
          </div>

          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description (optional)"
            className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
          />

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5 accent-indigo-500"
            />
            <span>
              <strong className="inline-flex items-center gap-1 text-white">
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" />
                Consent Verification:
              </strong>{" "}
              I confirm that these voice samples belong to me or I have explicit permission from the
              speaker.
            </span>
          </label>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={creating || !hasMinimum || !consentAccepted || !name.trim()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {creating && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{creating ? "Creating Cloned Voice..." : "Create Cloned Voice"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
