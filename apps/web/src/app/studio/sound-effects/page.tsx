"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Repeat, Star, Trash2, Wand2 } from "lucide-react";
import { WaveformPlayer } from "@/components/WaveformPlayer";

interface JobItem {
  id: string;
  title: string;
  prompt: string;
  outputUrl: string | null;
  durationMs: number;
  creditsUsed: number;
  waveformPeaks: number[];
  isFavorite: boolean;
  createdAt: string;
}

const SFX_PRESETS = [
  { label: "UI Pop Click", prompt: "Create a short, friendly 'pop' sound effect for UI button click", duration: 2 },
  { label: "Cinematic Riser", prompt: "Cinematic tension riser sound effect building to impact", duration: 5 },
  { label: "Rain on Window", prompt: "Gentle steady rain ambience on glass window", duration: 8 },
  { label: "Bass Boom", prompt: "Deep sub bass cinematic boom impact", duration: 3 },
  { label: "Alert Ping", prompt: "Clean futuristic UI alert chime notification", duration: 2 },
  { label: "Footsteps on Gravel", prompt: "Footsteps walking steadily on dry gravel", duration: 5 },
];

export default function SoundEffectsPage() {
  const [tab, setTab] = useState<"explore" | "history" | "favorites">("explore");
  const [prompt, setPrompt] = useState("");
  const [durationSec, setDurationSec] = useState(4);
  const [looping, setLooping] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<JobItem[]>([]);

  const loadJobs = useCallback(async () => {
    const resp = await fetch("/api/tools/jobs?tool=sfx", { cache: "no-store" });
    if (resp.ok) {
      const data = await resp.json();
      setJobs(data.jobs || []);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/tools/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "sfx", prompt, durationSec, looping }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed to generate sound effect");
      window.dispatchEvent(new Event("vox-credits-updated"));
      await loadJobs();
      setTab("history");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sound effect generation failed");
    } finally {
      setLoading(false);
    }
  };

  const toggleFav = async (job: JobItem) => {
    const resp = await fetch("/api/tools/jobs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: job.id, isFavorite: !job.isFavorite }),
    });
    if (resp.ok) {
      setJobs((prev) =>
        prev.map((j) => (j.id === job.id ? { ...j, isFavorite: !j.isFavorite } : j))
      );
    }
  };

  const deleteJob = async (id: string) => {
    const resp = await fetch(`/api/tools/jobs?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (resp.ok) setJobs((prev) => prev.filter((j) => j.id !== id));
  };

  const visibleJobs = tab === "favorites" ? jobs.filter((j) => j.isFavorite) : jobs;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Sound Effects</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Generate custom UI sounds, cinematic risers, ambience, and looping SFX from text.
          </p>
        </div>

        <div className="flex rounded-xl border border-white/10 bg-[#111116] p-1 text-xs font-medium">
          {(["explore", "history", "favorites"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-3.5 py-1.5 capitalize transition ${
                tab === t ? "bg-indigo-500 text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Prompt Bar */}
      <div className="rounded-2xl border border-white/10 bg-[#111116] p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {SFX_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setPrompt(p.prompt);
                setDurationSec(p.duration);
              }}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-zinc-300 hover:bg-white/10"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe a sound (e.g., rain on window, cinematic tension riser, UI click)..."
            className="flex-1 rounded-xl border border-white/10 bg-[#09090d] px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading || prompt.trim().length < 2}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
            <span>{loading ? "Synthesizing..." : "Generate SFX"}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-zinc-400">
          <div className="flex items-center gap-3">
            <span>Duration: {durationSec}s</span>
            <input
              type="range"
              min={1}
              max={15}
              step={1}
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              className="w-32 accent-indigo-500"
            />
          </div>
          <button
            type="button"
            onClick={() => setLooping((l) => !l)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 transition ${
              looping
                ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-200"
                : "border-white/10 bg-white/5 text-zinc-400"
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            <span>Looping: {looping ? "On" : "Off"}</span>
          </button>
          <span className="ml-auto tabular-nums">{durationSec * 20} credits</span>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>

      {/* Results List */}
      <div className="space-y-3">
        {visibleJobs.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#111116] p-8 text-center text-sm text-zinc-400">
            {tab === "favorites"
              ? "No favorite sound effects yet."
              : "Pick a preset or enter a sound description above to generate your first SFX."}
          </div>
        ) : (
          visibleJobs.map((job) => (
            <div
              key={job.id}
              className="space-y-2.5 rounded-2xl border border-white/10 bg-[#111116] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="truncate text-sm font-medium text-white">{job.title}</div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleFav(job)}
                    className={`rounded-lg p-1.5 ${
                      job.isFavorite ? "text-amber-400" : "text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    <Star className="h-4 w-4" fill={job.isFavorite ? "currentColor" : "none"} />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteJob(job.id)}
                    className="rounded-lg p-1.5 text-zinc-500 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {job.outputUrl && (
                <WaveformPlayer
                  src={job.outputUrl}
                  peaks={job.waveformPeaks}
                  durationMs={job.durationMs}
                  downloadName={`sfx-${job.id}.mp3`}
                  compact
                />
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
