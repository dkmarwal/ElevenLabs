"use client";

import { useState } from "react";
import { Loader2, Sparkles, Wand2 } from "lucide-react";
import { WaveformPlayer } from "./WaveformPlayer";

const DEMO_VOICES = [
  {
    id: "aria-en",
    name: "Aria",
    badge: "English (US)",
    sampleText:
      "Welcome to VoxStudio. Turn any product script into studio-normalized speech in English or Hindi in seconds.",
  },
  {
    id: "andrew-en",
    name: "Andrew",
    badge: "English (US)",
    sampleText:
      "Built for creators and developers. Stream natural speech over REST APIs with predictable per-character credits.",
  },
  {
    id: "neerja-in",
    name: "Neerja",
    badge: "English (India)",
    sampleText:
      "Hello! VoxStudio helps teams across India launch expressive voiceovers, tutorials, and conversational assistants.",
  },
  {
    id: "swara-hi",
    name: "Swara",
    badge: "Hindi",
    sampleText:
      "नमस्ते! VoxStudio के साथ आप अपनी हिंदी स्क्रिप्ट को कुछ ही सेकंड में स्पष्ट और प्राकृतिक ऑडियो में बदल सकते हैं।",
  },
];

export function LandingPlayground() {
  const [selectedVoice, setSelectedVoice] = useState(DEMO_VOICES[0]);
  const [text, setText] = useState(DEMO_VOICES[0].sampleText);
  const [emotion, setEmotion] = useState("warm");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioResult, setAudioResult] = useState<{
    src: string;
    peaks: number[];
    durationMs: number;
    providerUsed: string;
  } | null>(null);

  const handleVoicePick = (voice: (typeof DEMO_VOICES)[number]) => {
    setSelectedVoice(voice);
    setText(voice.sampleText);
    setError(null);
  };

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/tts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voiceId: selectedVoice.id,
          text,
          emotion,
          demoPlayground: true,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Synthesis failed");
      }

      const src = data.audioDataUrl || data.generation?.audioUrl;
      const peaks = data.waveformPeaks || data.generation?.waveformPeaks;
      const durationMs = data.durationMs || data.generation?.durationMs || 0;
      const providerUsed = data.providerUsed || data.generation?.providerUsed || "hybrid";

      setAudioResult({ src, peaks, durationMs, providerUsed });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not synthesize speech");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-[#111116]/90 p-5 shadow-2xl shadow-indigo-950/30 backdrop-blur sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Interactive Live TTS Playground</span>
        </div>
        <span className="text-xs text-zinc-400">{text.length} / 350 chars</span>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {DEMO_VOICES.map((voice) => {
          const active = voice.id === selectedVoice.id;
          return (
            <button
              key={voice.id}
              type="button"
              onClick={() => handleVoicePick(voice)}
              className={`rounded-xl border px-3 py-2 text-left transition ${
                active
                  ? "border-indigo-500/70 bg-indigo-500/15 text-white"
                  : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/20 hover:bg-white/[0.06]"
              }`}
            >
              <div className="text-sm font-semibold">{voice.name}</div>
              <div className="text-[11px] text-zinc-400">{voice.badge}</div>
            </button>
          );
        })}
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 350))}
        rows={4}
        placeholder="Type English or Hindi text to hear instant speech synthesis..."
        className="w-full resize-none rounded-xl border border-white/10 bg-[#09090d] p-3.5 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
      />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {["neutral", "warm", "cheerful", "calm", "serious"].map((tone) => (
            <button
              key={tone}
              type="button"
              onClick={() => setEmotion(tone)}
              className={`rounded-full px-3 py-1 text-xs font-medium capitalize transition ${
                emotion === tone
                  ? "bg-white text-zinc-950"
                  : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
              }`}
            >
              {tone}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading || !text.trim()}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
          <span>{loading ? "Synthesizing..." : "Generate Speech"}</span>
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {audioResult && (
        <div className="mt-4">
          <WaveformPlayer
            src={audioResult.src}
            peaks={audioResult.peaks}
            durationMs={audioResult.durationMs}
            title={`${selectedVoice.name} • ${selectedVoice.badge}`}
            subtitle={`Engine: ${audioResult.providerUsed}`}
            downloadName={`voxstudio-${selectedVoice.id}.mp3`}
            autoPlay
          />
        </div>
      )}
    </div>
  );
}
