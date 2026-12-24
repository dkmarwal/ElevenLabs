"use client";

import { useCallback, useEffect, useState } from "react";
import { Captions, Copy, Download, Loader2, Trash2, Upload } from "lucide-react";
import { MicCaptureButton } from "@/components/MicCaptureButton";

interface TranscriptSegment {
  id: number;
  start: number;
  end: number;
  text: string;
}

interface SttJob {
  id: string;
  title: string;
  prompt: string;
  outputUrl?: string | null;
  durationMs: number;
  createdAt: string;
  metadata: {
    language?: string;
    segments?: TranscriptSegment[];
  };
}

function formatSrtTime(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs
    .toString()
    .padStart(2, "0")},${ms.toString().padStart(3, "0")}`;
}

export default function SpeechToTextPage() {
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState("auto");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<SttJob[]>([]);
  const [search, setSearch] = useState("");

  const loadJobs = useCallback(async () => {
    const resp = await fetch("/api/tools/jobs?tool=stt", { cache: "no-store" });
    if (resp.ok) {
      const data = await resp.json();
      setJobs(data.jobs || []);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleTranscribe = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("tool", "stt");
      form.append("file", file);
      form.append("language", language);
      const resp = await fetch("/api/tools/run", { method: "POST", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Transcription failed");
      setFile(null);
      window.dispatchEvent(new Event("vox-credits-updated"));
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transcription failed");
    } finally {
      setLoading(false);
    }
  };

  const downloadSrt = (job: SttJob) => {
    const segs = job.metadata?.segments || [];
    const srt = segs
      .map((s, i) => `${i + 1}\n${formatSrtTime(s.start)} --> ${formatSrtTime(s.end)}\n${s.text}\n`)
      .join("\n");
    const blob = new Blob([srt || job.prompt], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${job.title.replace(/\.[^.]+$/, "")}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const deleteJob = async (id: string) => {
    const resp = await fetch(`/api/tools/jobs?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (resp.ok) setJobs((prev) => prev.filter((j) => j.id !== id));
  };

  const filtered = search.trim()
    ? jobs.filter(
        (j) =>
          j.title.toLowerCase().includes(search.toLowerCase()) ||
          j.prompt.toLowerCase().includes(search.toLowerCase())
      )
    : jobs;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Speech to Text</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Transcribe audio and video files locally with faster-whisper (English, Hindi &amp;
          multi-language) and export SRT subtitles.
        </p>
      </div>

      <div className="rounded-2xl border border-dashed border-white/15 bg-[#111116] p-7 text-center">
        <Captions className="mx-auto mb-3 h-8 w-8 text-indigo-400" />
        <p className="text-sm text-zinc-300">
          Drop audio or video files to transcribe, or record straight from your microphone.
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
          <MicCaptureButton
            label="Transcribe Live Mic"
            onCaptured={(f) => setFile(f)}
            onError={(m) => setError(m)}
          />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="rounded-xl border border-white/15 bg-[#09090d] px-3 py-2 text-xs text-white"
          >
            <option value="auto">Auto-detect language</option>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
          </select>
        </div>

        {file && (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <span className="text-xs text-zinc-300">
              Ready: <strong>{file.name}</strong>
            </span>
            <button
              type="button"
              onClick={handleTranscribe}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{loading ? "Transcribing..." : "Start Transcription (100 credits)"}</span>
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>

      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search transcripts..."
        className="w-full rounded-xl border border-white/10 bg-[#111116] px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
      />

      <div className="space-y-3">
        {filtered.map((job) => (
          <div key={job.id} className="space-y-3 rounded-2xl border border-white/10 bg-[#111116] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-white">{job.title}</div>
                <div className="text-xs text-zinc-400">
                  Detected: {(job.metadata?.language || "unknown").toUpperCase()} •{" "}
                  {(job.durationMs / 1000).toFixed(1)}s
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(job.prompt)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/10"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadSrt(job)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>SRT</span>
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
            <p className="rounded-xl border border-white/5 bg-[#09090d] p-3 text-sm leading-relaxed text-zinc-200">
              {job.prompt || "(No clear speech detected in this recording.)"}
            </p>
            {job.outputUrl && (
              <audio controls src={job.outputUrl} className="h-8 w-full" />
            )}
            {job.metadata?.segments && job.metadata.segments.length > 0 && (
              <div className="max-h-40 space-y-1 overflow-y-auto text-xs text-zinc-400">
                {job.metadata.segments.map((seg) => (
                  <div key={seg.id} className="flex gap-3">
                    <span className="shrink-0 font-mono text-indigo-300">
                      [{seg.start.toFixed(1)}s – {seg.end.toFixed(1)}s]
                    </span>
                    <span>{seg.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
