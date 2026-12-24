"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Trash2, Upload } from "lucide-react";
import { MicCaptureButton } from "@/components/MicCaptureButton";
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
  metadata: { voiceName?: string; providerUsed?: string };
}

export default function VoiceChangerPage() {
  const [voices, setVoices] = useState<VoiceItem[]>([]);
  const [voiceId, setVoiceId] = useState("aria-en");
  const [language, setLanguage] = useState("auto");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<JobItem[]>([]);

  const loadAll = useCallback(async () => {
    const [vResp, jResp] = await Promise.all([
      fetch("/api/voices"),
      fetch("/api/tools/jobs?tool=changer", { cache: "no-store" }),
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

  const handleConvert = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("tool", "changer");
      form.append("file", file);
      form.append("voiceId", voiceId);
      form.append("language", language);
      const resp = await fetch("/api/tools/run", { method: "POST", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Voice changer conversion failed");
      setFile(null);
      window.dispatchEvent(new Event("vox-credits-updated"));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Voice conversion failed");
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
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Voice Changer (Speech-to-Speech)
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Upload or record your speech and transform it into any catalog or cloned voice.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#111116] p-7 text-center lg:col-span-2">
          <RefreshCw className="mx-auto mb-3 h-8 w-8 text-indigo-400" />
          <p className="text-sm text-zinc-300">
            Upload audio/video (up to 50 MB) or record your voice directly.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white hover:bg-white/10">
              <Upload className="h-4 w-4 text-indigo-400" />
              <span>Upload Audio / Video</span>
              <input
                type="file"
                accept="audio/*,video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setFile(f);
                }}
              />
            </label>
            <MicCaptureButton onCaptured={(f) => setFile(f)} onError={(m) => setError(m)} />
          </div>

          {file && (
            <div className="mt-5 space-y-3">
              <div className="text-xs text-zinc-300">
                Selected: <strong>{file.name}</strong> ({Math.round(file.size / 1024)} KB)
              </div>
              <button
                type="button"
                onClick={handleConvert}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{loading ? "Converting Speech..." : "Generate Speech (150 credits)"}</span>
              </button>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}
        </div>

        <div className="space-y-4 rounded-2xl border border-white/10 bg-[#111116] p-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Target Voice</label>
            <select
              value={voiceId}
              onChange={(e) => setVoiceId(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2.5 text-sm text-white"
            >
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.isCustom ? "[Cloned] " : ""}
                  {v.name} — {v.languageLabel}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Source Language
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2.5 text-sm text-white"
            >
              <option value="auto">Auto Detect (EN / HI)</option>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
            </select>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {jobs.map((job) => (
          <div key={job.id} className="space-y-2 rounded-2xl border border-white/10 bg-[#111116] p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium text-white">{job.title}</div>
                <div className="text-xs text-zinc-400">Transcript: &ldquo;{job.prompt}&rdquo;</div>
              </div>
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
                downloadName={`voice-changer-${job.id}.mp3`}
                compact
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
