"use client";

import { useCallback, useEffect, useState } from "react";
import { Clapperboard, Loader2, Trash2 } from "lucide-react";
import { WaveformPlayer } from "@/components/WaveformPlayer";

interface VoiceItem {
  id: string;
  name: string;
  languageLabel: string;
  isCustom: boolean;
}

interface JobItem {
  id: string;
  title: string;
  outputUrl: string | null;
  durationMs: number;
  waveformPeaks: number[];
  metadata: { voiceName?: string; musicPrompt?: string };
}

export default function ProductionsPage() {
  const [voices, setVoices] = useState<VoiceItem[]>([]);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [title, setTitle] = useState("Podcast Intro Mix");
  const [voiceId, setVoiceId] = useState("andrew-en");
  const [voiceText, setVoiceText] = useState(
    "Welcome back to the Builders Podcast! Today we are exploring how local-first AI tools are changing audio production."
  );
  const [musicPrompt, setMusicPrompt] = useState("Upbeat modern podcast background groove");
  const [sfxPrompt, setSfxPrompt] = useState("cinematic transition whoosh");
  const [musicVolume, setMusicVolume] = useState(0.25);
  const [bpm, setBpm] = useState(118);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [vResp, jResp] = await Promise.all([
      fetch("/api/voices"),
      fetch("/api/tools/jobs?tool=production", { cache: "no-store" }),
    ]);
    if (vResp.ok) {
      const vd = await vResp.json();
      setVoices(vd.voices || []);
    }
    if (jResp.ok) {
      const jd = await jResp.json();
      setJobs(jd.jobs || []);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleMix = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/tools/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: "production",
          title,
          voiceId,
          voiceText,
          musicPrompt,
          sfxPrompt,
          musicVolume,
          bpm,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Production mix failed");
      window.dispatchEvent(new Event("vox-credits-updated"));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Production mix failed");
    } finally {
      setLoading(false);
    }
  };

  const deleteJob = async (id: string) => {
    const resp = await fetch(`/api/tools/jobs?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (resp.ok) setJobs((prev) => prev.filter((j) => j.id !== id));
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Productions</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Multi-track audio mixer combining Voiceover + Intro SFX + Music Bed into one mastered
          MP3.
        </p>
      </div>

      <form
        onSubmit={handleMix}
        className="space-y-4 rounded-2xl border border-white/10 bg-[#111116] p-5"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Production Title"
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2.5 text-sm text-white"
          />
          <select
            value={voiceId}
            onChange={(e) => setVoiceId(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2.5 text-sm text-white"
          >
            {voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.isCustom ? "[Cloned] " : ""}
                {v.name} ({v.languageLabel})
              </option>
            ))}
          </select>
        </div>

        <textarea
          rows={3}
          required
          value={voiceText}
          onChange={(e) => setVoiceText(e.target.value)}
          placeholder="Track 1 — Voiceover Script"
          className="w-full rounded-xl border border-white/10 bg-[#09090d] p-3.5 text-sm text-white"
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="text"
            value={musicPrompt}
            onChange={(e) => setMusicPrompt(e.target.value)}
            placeholder="Track 2 — Music Bed Prompt"
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
          />
          <input
            type="text"
            value={sfxPrompt}
            onChange={(e) => setSfxPrompt(e.target.value)}
            placeholder="Track 3 — Intro SFX Prompt (optional)"
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-400">
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-2">
              <span>Music Vol: {Math.round(musicVolume * 100)}%</span>
              <input
                type="range"
                min={0.05}
                max={0.8}
                step={0.05}
                value={musicVolume}
                onChange={(e) => setMusicVolume(Number(e.target.value))}
                className="w-24 accent-indigo-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <span>BPM: {bpm}</span>
              <input
                type="range"
                min={70}
                max={165}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="w-24 accent-indigo-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !voiceText.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Clapperboard className="h-4 w-4" />
            )}
            <span>{loading ? "Mixing Tracks..." : "Render Multi-Track Mix"}</span>
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </form>

      <div className="space-y-3">
        {jobs.map((job) => (
          <div key={job.id} className="space-y-2 rounded-2xl border border-white/10 bg-[#111116] p-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-white">{job.title}</div>
              <button
                type="button"
                onClick={() => deleteJob(job.id)}
                className="rounded p-1 text-zinc-500 hover:text-rose-300"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            {job.outputUrl && (
              <WaveformPlayer
                src={job.outputUrl}
                peaks={job.waveformPeaks}
                durationMs={job.durationMs}
                downloadName={`production-${job.id}.mp3`}
                compact
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
