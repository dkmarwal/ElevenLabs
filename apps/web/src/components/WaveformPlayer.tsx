"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Pause, Play, Volume2 } from "lucide-react";

interface WaveformPlayerProps {
  src: string;
  peaks?: number[];
  durationMs?: number;
  title?: string;
  subtitle?: string;
  downloadName?: string;
  compact?: boolean;
  autoPlay?: boolean;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function WaveformPlayer({
  src,
  peaks,
  durationMs,
  title,
  subtitle,
  downloadName,
  compact = false,
  autoPlay = false,
}: WaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationMs ? durationMs / 1000 : 0);

  const bars = useMemo(() => {
    if (peaks && peaks.length > 0) return peaks;
    return Array.from({ length: 48 }, (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.45)));
  }, [peaks]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    setCurrentTime(0);
    setIsPlaying(false);
    if (durationMs) setDuration(durationMs / 1000);
    if (autoPlay) {
      el.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }
  }, [src, durationMs, autoPlay]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleSeek = (ratio: number) => {
    const el = audioRef.current;
    if (!el) return;
    const total = el.duration || duration || 0;
    if (total > 0) {
      el.currentTime = Math.max(0, Math.min(total, ratio * total));
      setCurrentTime(el.currentTime);
    }
  };

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div
      className={`rounded-xl border border-white/10 bg-[#121217] ${
        compact ? "p-3" : "p-4"
      }`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => setIsPlaying(false)}
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? "Pause audio" : "Play audio"}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400"
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-0.5" />}
        </button>

        <div className="min-w-0 flex-1">
          {(title || subtitle) && (
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <div className="truncate text-sm font-medium text-zinc-100">{title}</div>
              {subtitle && <div className="shrink-0 text-xs text-zinc-400">{subtitle}</div>}
            </div>
          )}

          <div
            className="flex h-9 cursor-pointer items-center gap-[3px]"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              handleSeek((e.clientX - rect.left) / rect.width);
            }}
            role="slider"
            aria-label="Audio progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
          >
            {bars.map((peak, idx) => {
              const active = idx / bars.length <= progress;
              const heightPct = Math.max(18, Math.min(100, Math.round(peak * 100)));
              return (
                <div
                  key={idx}
                  style={{ height: `${heightPct}%` }}
                  className={`flex-1 rounded-full transition-colors ${
                    active ? "bg-indigo-400" : "bg-zinc-700/80 hover:bg-zinc-600"
                  }`}
                />
              );
            })}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-zinc-400">
          <Volume2 className="hidden h-3.5 w-3.5 sm:block" />
          <span>
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
          {downloadName && (
            <a
              href={src.startsWith("data:") ? src : `${src}?download=1`}
              download={downloadName}
              className="ml-1 inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
              title="Download audio"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Download</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
