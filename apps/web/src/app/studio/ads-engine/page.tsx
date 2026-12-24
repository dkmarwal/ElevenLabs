"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Megaphone, Sparkles, Trash2 } from "lucide-react";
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
  prompt: string;
  outputUrl: string | null;
  durationMs: number;
  waveformPeaks: number[];
}

export default function AdsEnginePage() {
  const [voices, setVoices] = useState<VoiceItem[]>([]);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [productName, setProductName] = useState("VoxStudio Pro");
  const [offer, setOffer] = useState("50% off annual creator plans this week");
  const [voiceId, setVoiceId] = useState("aria-en");
  const [adScript, setAdScript] = useState(
    "Tired of spending hours recording voiceovers? Meet VoxStudio Pro! Clone your voice in seconds and get 50% off annual creator plans this week."
  );
  const [musicPrompt, setMusicPrompt] = useState("Energetic upbeat commercial pop beat");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [vResp, jResp] = await Promise.all([
      fetch("/api/voices"),
      fetch("/api/tools/jobs?tool=ads", { cache: "no-store" }),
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

  const draftScript = () => {
    setAdScript(
      `Ready to level up with ${productName || "our brand"}? ${
        offer || "Discover studio quality today"
      }. Try it now and hear the difference!`
    );
  };

  const handleGenerateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/tools/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: "ads",
          title: `${productName} Ad Spot`,
          voiceId,
          voiceText: adScript,
          musicPrompt,
          sfxPrompt: "cinematic tension riser",
          musicVolume: 0.28,
          bpm: 124,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Ad spot generation failed");
      window.dispatchEvent(new Event("vox-credits-updated"));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ad spot generation failed");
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
        <h1 className="text-2xl font-bold tracking-tight text-white">Ads Engine</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Produce ready-to-air audio ads with punchy voiceover, intro riser SFX, and upbeat music.
        </p>
      </div>

      <form
        onSubmit={handleGenerateAd}
        className="space-y-4 rounded-2xl border border-white/10 bg-[#111116] p-5"
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            value={productName}
            onChange={(e) => setProductName(e.target.value)}
            placeholder="Product / Brand"
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
          />
          <input
            type="text"
            value={offer}
            onChange={(e) => setOffer(e.target.value)}
            placeholder="Key Offer / CTA"
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
          />
          <button
            type="button"
            onClick={draftScript}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-white hover:bg-white/10"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            <span>Draft Ad Script</span>
          </button>
        </div>

        <textarea
          rows={3}
          required
          value={adScript}
          onChange={(e) => setAdScript(e.target.value)}
          className="w-full rounded-xl border border-white/10 bg-[#09090d] p-3.5 text-sm text-white"
        />

        <div className="grid gap-3 sm:grid-cols-2">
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
          <input
            type="text"
            value={musicPrompt}
            onChange={(e) => setMusicPrompt(e.target.value)}
            placeholder="Background music mood"
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2.5 text-sm text-white"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading || !adScript.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Megaphone className="h-4 w-4" />
            )}
            <span>{loading ? "Producing Ad Spot..." : "Generate Mastered Ad Spot"}</span>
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
                downloadName={`ad-${job.id}.mp3`}
                compact
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
