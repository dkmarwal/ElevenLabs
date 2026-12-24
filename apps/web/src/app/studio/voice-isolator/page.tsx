"use client";

import { useCallback, useEffect, useState } from "react";
import { AudioLines, Loader2, Trash2, Upload } from "lucide-react";
import { MicCaptureButton } from "@/components/MicCaptureButton";
import { WaveformPlayer } from "@/components/WaveformPlayer";

interface JobItem {
  id: string;
  title: string;
  outputUrl: string | null;
  durationMs: number;
  waveformPeaks: number[];
  createdAt: string;
}

export default function VoiceIsolatorPage() {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<JobItem[]>([]);

  const loadJobs = useCallback(async () => {
    const resp = await fetch("/api/tools/jobs?tool=isolator", { cache: "no-store" });
    if (resp.ok) {
      const data = await resp.json();
      setJobs(data.jobs || []);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleIsolate = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("tool", "isolator");
      form.append("file", file);
      const resp = await fetch("/api/tools/run", { method: "POST", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Voice isolation failed");
      setFile(null);
      window.dispatchEvent(new Event("vox-credits-updated"));
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Voice isolation failed");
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
        <h1 className="text-2xl font-bold tracking-tight text-white">Voice Isolator</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Strip background noise, room echo, and hum from interviews, tutorials, or mic recordings.
        </p>
      </div>

      <div className="rounded-2xl border border-dashed border-white/15 bg-[#111116] p-8 text-center">
        <AudioLines className="mx-auto mb-3 h-8 w-8 text-indigo-400" />
        <p className="text-sm text-zinc-300">
          Drop or upload an audio/video file, or record straight from your microphone.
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
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <span className="text-xs text-zinc-300">
              Ready: <strong>{file.name}</strong> ({Math.round(file.size / 1024)} KB)
            </span>
            <button
              type="button"
              onClick={handleIsolate}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{loading ? "Isolating Vocals..." : "Isolate Clean Vocals (100 credits)"}</span>
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>

      <div className="space-y-3">
        {jobs.map((job) => (
          <div key={job.id} className="space-y-2 rounded-2xl border border-white/10 bg-[#111116] p-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-medium text-white">{job.title}</div>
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
                downloadName={`isolated-${job.id}.mp3`}
                compact
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
