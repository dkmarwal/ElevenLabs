"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Languages, Loader2, Trash2, Upload } from "lucide-react";
import { WaveformPlayer } from "@/components/WaveformPlayer";

interface VoiceItem {
  id: string;
  name: string;
  languageLabel: string;
  isCustom: boolean;
}

interface DubJob {
  id: string;
  title: string;
  outputUrl: string | null;
  outputFormat: string;
  durationMs: number;
  waveformPeaks: number[];
  metadata: {
    sourceLanguage?: string;
    targetLanguage?: string;
    sourceText?: string;
    translatedText?: string;
    voiceName?: string;
  };
}

export default function DubbingPage() {
  const [voices, setVoices] = useState<VoiceItem[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [targetLanguage, setTargetLanguage] = useState("hi");
  const [voiceId, setVoiceId] = useState("swara-hi");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<DubJob[]>([]);

  const loadAll = useCallback(async () => {
    const [vResp, jResp] = await Promise.all([
      fetch("/api/voices"),
      fetch("/api/tools/jobs?tool=dubbing", { cache: "no-store" }),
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

  const handleDub = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("tool", "dubbing");
      form.append("file", file);
      form.append("targetLanguage", targetLanguage);
      form.append("voiceId", voiceId);
      const resp = await fetch("/api/tools/run", { method: "POST", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Dubbing failed");
      setFile(null);
      window.dispatchEvent(new Event("vox-credits-updated"));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dubbing failed");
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
        <h1 className="text-2xl font-bold tracking-tight text-white">AI Dubbing</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Upload audio or MP4 video to transcribe, translate, and re-voice into Hindi, English,
          Spanish, French, or German.
        </p>
      </div>

      <div className="space-y-4 rounded-2xl border border-white/10 bg-[#111116] p-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-[#09090d] px-4 py-3 text-xs font-medium text-white hover:border-indigo-500">
            <Upload className="h-4 w-4 text-indigo-400" />
            <span className="truncate">{file ? file.name : "Select Audio / Video"}</span>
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

          <select
            value={targetLanguage}
            onChange={(e) => setTargetLanguage(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-3 text-sm text-white"
          >
            <option value="hi">Dub to Hindi</option>
            <option value="en">Dub to English</option>
            <option value="es">Dub to Spanish</option>
            <option value="fr">Dub to French</option>
            <option value="de">Dub to German</option>
          </select>

          <select
            value={voiceId}
            onChange={(e) => setVoiceId(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-3 text-sm text-white"
          >
            {voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.isCustom ? "[Cloned] " : ""}
                {v.name} ({v.languageLabel})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-zinc-400">
            Video uploads automatically return a dubbed `.mp4` with replaced audio track.
          </span>
          <button
            type="button"
            onClick={handleDub}
            disabled={loading || !file}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Languages className="h-4 w-4" />
            )}
            <span>{loading ? "Dubbing Media..." : "Start Dubbing (250 credits)"}</span>
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>

      <div className="space-y-4">
        {jobs.map((job) => (
          <div key={job.id} className="space-y-3 rounded-2xl border border-white/10 bg-[#111116] p-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold text-white">{job.title}</div>
                <div className="text-xs text-zinc-400">
                  {(job.metadata?.sourceLanguage || "auto").toUpperCase()} →{" "}
                  {(job.metadata?.targetLanguage || "").toUpperCase()} • Voice:{" "}
                  {job.metadata?.voiceName}
                </div>
              </div>
              <button
                type="button"
                onClick={() => deleteJob(job.id)}
                className="rounded p-1 text-zinc-500 hover:text-rose-300"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            {job.metadata?.translatedText && (
              <div className="grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-xl bg-[#09090d] p-3 text-zinc-400">
                  <strong className="block text-zinc-300">Source Transcript</strong>
                  {job.metadata.sourceText}
                </div>
                <div className="rounded-xl bg-[#09090d] p-3 text-zinc-200">
                  <strong className="block text-indigo-300">Translated Dub Script</strong>
                  {job.metadata.translatedText}
                </div>
              </div>
            )}

            {job.outputUrl && job.outputFormat === "mp4" ? (
              <div className="space-y-2">
                <video controls src={job.outputUrl} className="max-h-72 w-full rounded-xl bg-black" />
                <a
                  href={`${job.outputUrl}?download=1`}
                  download={`dubbed-${job.id}.mp4`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Dubbed MP4</span>
                </a>
              </div>
            ) : (
              job.outputUrl && (
                <WaveformPlayer
                  src={job.outputUrl}
                  peaks={job.waveformPeaks}
                  durationMs={job.durationMs}
                  downloadName={`dubbed-${job.id}.mp3`}
                  compact
                />
              )
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
