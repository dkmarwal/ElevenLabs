"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RotateCcw, Trash2 } from "lucide-react";
import { WaveformPlayer } from "@/components/WaveformPlayer";

interface HistoryItem {
  id: string;
  voiceId: string;
  voiceName: string;
  text: string;
  characterCount: number;
  creditsUsed: number;
  language: string;
  format: "mp3" | "wav";
  providerUsed: string;
  audioUrl: string;
  durationMs: number;
  waveformPeaks: number[];
  createdAt: string;
}

export default function HistoryPage() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch("/api/history", { cache: "no-store" });
      const data = await resp.json();
      setItems(data.generations || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleDelete = async (id: string) => {
    const resp = await fetch(`/api/history/${id}`, { method: "DELETE" });
    if (resp.ok) {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Generation History</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Replay, regenerate, or download past MP3 and WAV studio generations.
        </p>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-white/10 bg-[#111116] p-8 text-center text-sm text-zinc-400">
          Loading generation history...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#111116] p-10 text-center">
          <p className="text-sm text-zinc-400">No speech clips generated yet.</p>
          <Link
            href="/studio"
            className="mt-4 inline-flex rounded-xl bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400"
          >
            Generate your first clip
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="space-y-3 rounded-2xl border border-white/10 bg-[#111116] p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs font-semibold text-indigo-300">
                      {item.voiceName}
                    </span>
                    <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-[11px] uppercase text-zinc-400">
                      {item.format}
                    </span>
                    <span className="text-xs text-zinc-500">
                      {item.creditsUsed} credits • {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm text-zinc-200">{item.text}</p>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    href={`/studio?voiceId=${encodeURIComponent(item.voiceId)}&text=${encodeURIComponent(item.text)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Regenerate</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                    title="Delete clip"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <WaveformPlayer
                src={item.audioUrl}
                peaks={item.waveformPeaks}
                durationMs={item.durationMs}
                downloadName={`voxstudio-${item.id}.${item.format}`}
                compact
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
