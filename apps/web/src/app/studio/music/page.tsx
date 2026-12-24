"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Music as MusicIcon, Star, Trash2 } from "lucide-react";
import { WaveformPlayer } from "@/components/WaveformPlayer";

interface JobItem {
  id: string;
  title: string;
  outputUrl: string | null;
  durationMs: number;
  waveformPeaks: number[];
  isFavorite: boolean;
  metadata: { bpm?: number; durationSec?: number };
}

const MUSIC_PRESETS = [
  { label: "Upbeat Pop Anthem", prompt: "Create an uplifting pop track with bright synths, catchy melody, and steady 4/4 beat", bpm: 120 },
  { label: "Melancholy Piano Ballad", prompt: "Emotional melancholy solo piano ballad with warm ambient pads", bpm: 82 },
  { label: "Driving Electronic Track", prompt: "Driving electronic synthwave track with punchy kick and arpeggio", bpm: 128 },
  { label: "Lo-Fi Focus Beat", prompt: "Relaxing lo-fi ambient study beat with soft chords", bpm: 90 },
];

export default function MusicPage() {
  const [prompt, setPrompt] = useState(MUSIC_PRESETS[0].prompt);
  const [bpm, setBpm] = useState(120);
  const [durationSec, setDurationSec] = useState(16);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<JobItem[]>([]);

  const loadJobs = useCallback(async () => {
    const resp = await fetch("/api/tools/jobs?tool=music", { cache: "no-store" });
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
        body: JSON.stringify({ tool: "music", prompt, bpm, durationSec }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Music generation failed");
      window.dispatchEvent(new Event("vox-credits-updated"));
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Music generation failed");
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

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Music</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Compose custom instrumental backing tracks, beats, and ambient beds by mood and BPM.
        </p>
      </div>

      <div className="space-y-4 rounded-2xl border border-white/10 bg-[#111116] p-5">
        <div className="flex flex-wrap gap-2">
          {MUSIC_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setPrompt(p.prompt);
                setBpm(p.bpm);
              }}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-zinc-300 hover:bg-white/10"
            >
              {p.label}
            </button>
          ))}
        </div>

        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="w-full resize-none rounded-xl border border-white/10 bg-[#09090d] p-3.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6 text-xs text-zinc-400">
            <div className="flex items-center gap-2">
              <span>BPM: {bpm}</span>
              <input
                type="range"
                min={65}
                max={170}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="w-28 accent-indigo-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <span>Length: {durationSec}s</span>
              <input
                type="range"
                min={4}
                max={45}
                step={2}
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="w-28 accent-indigo-500"
              />
            </div>
            <span>{durationSec * 25} credits</span>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading || !prompt.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <MusicIcon className="h-4 w-4" />}
            <span>{loading ? "Composing..." : "Generate Music"}</span>
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>

      <div className="space-y-3">
        {jobs.map((job) => (
          <div key={job.id} className="space-y-2 rounded-2xl border border-white/10 bg-[#111116] p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium text-white">{job.title}</div>
                <div className="text-xs text-zinc-400">{job.metadata?.bpm || 120} BPM</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleFav(job)}
                  className={`rounded p-1 ${job.isFavorite ? "text-amber-400" : "text-zinc-500"}`}
                >
                  <Star className="h-4 w-4" fill={job.isFavorite ? "currentColor" : "none"} />
                </button>
                <button
                  type="button"
                  onClick={() => deleteJob(job.id)}
                  className="rounded p-1 text-zinc-500 hover:text-rose-300"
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
                downloadName={`music-${job.id}.mp3`}
                compact
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
