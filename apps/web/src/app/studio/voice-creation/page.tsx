"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Mic, Sparkles, Wand2, X } from "lucide-react";

export default function VoiceCreationPage() {
  const [showDesign, setShowDesign] = useState(false);
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("en");
  const [accent, setAccent] = useState("British");
  const [gender, setGender] = useState("male");
  const [useCase, setUseCase] = useState("narration");
  const [emotion, setEmotion] = useState("serious");
  const [description, setDescription] = useState(
    "Authoritative British executive voice with calm pacing and warm studio presence."
  );
  const [previewText, setPreviewText] = useState(
    "Welcome to our quarterly product briefing. Every detail has been crafted for clarity."
  );
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdVoice, setCreatedVoice] = useState<{
    id: string;
    name: string;
    sampleAudioUrl: string;
  } | null>(null);

  const handleDesignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const resp = await fetch("/api/tools/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: "voice_design",
          name,
          language,
          accent,
          gender,
          useCase,
          emotion,
          description,
          previewText,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not create designed voice");
      setCreatedVoice(data.voice);
      setShowDesign(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Voice Design failed");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Voice Creation</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Clone your voice from 10 seconds, build a multi-sample pro profile, or design a synthetic
          character from a prompt.
        </p>
      </div>

      {createdVoice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <div>
            <div className="text-sm font-semibold text-emerald-200">
              Designed voice &ldquo;{createdVoice.name}&rdquo; saved to your Voice Library!
            </div>
            {createdVoice.sampleAudioUrl && (
              <audio controls src={createdVoice.sampleAudioUrl} className="mt-2 h-8" />
            )}
          </div>
          <Link
            href={`/studio?voiceId=${encodeURIComponent(createdVoice.id)}`}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            Use in Speech Studio →
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Instant Voice Clone */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#111116] p-6">
          <div>
            <h2 className="text-lg font-semibold text-white">Instant Voice Clone</h2>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              Clone your voice with 10–30 seconds of clean audio. Supports English, Hindi &amp;
              Hinglish zero-shot XTTS-v2 synthesis.
            </p>
            <div className="my-8 flex flex-col items-center">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 via-teal-500 to-indigo-600 shadow-lg shadow-teal-500/20">
                <Mic className="h-8 w-8 text-white" />
              </div>
              <div className="mt-4 flex w-full max-w-[200px] justify-between text-[11px] text-zinc-500">
                <span>Min: 10 sec</span>
                <span>Best: 30–45 sec</span>
              </div>
            </div>
          </div>
          <Link
            href="/studio/voice-creation/instant"
            className="inline-flex w-full items-center justify-center rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200"
          >
            Create new
          </Link>
        </div>

        {/* Professional Voice Clone */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#111116] p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-white">Professional Voice Clone</h2>
              <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                Multi-Sample
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              Build an extended multi-recording reference profile by appending multiple clean English
              and Hindi studio samples with FFmpeg normalization.
            </p>
            <div className="my-8 flex flex-col items-center">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-fuchsia-400 via-violet-500 to-indigo-600 shadow-lg shadow-violet-500/20">
                <Sparkles className="h-8 w-8 text-white" />
              </div>
              <div className="mt-4 flex w-full max-w-[200px] justify-between text-[11px] text-zinc-500">
                <span>Min: 1 sample</span>
                <span>Append up to 45s+</span>
              </div>
            </div>
          </div>
          <Link
            href="/studio/voices"
            className="inline-flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
          >
            Open Pro Samples
          </Link>
        </div>

        {/* Voice Design */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#111116] p-6">
          <div>
            <h2 className="text-lg font-semibold text-white">Voice Design</h2>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              Design a character or narrator voice from accent, gender, tone, and style prompts and
              save it directly to your workspace library.
            </p>
            <div className="my-8 flex flex-col items-center">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 via-orange-500 to-rose-600 shadow-lg shadow-amber-500/20">
                <Wand2 className="h-8 w-8 text-white" />
              </div>
              <div className="mt-4 flex flex-wrap justify-center gap-1.5 text-[10px] text-zinc-400">
                <span className="rounded bg-white/5 px-2 py-0.5">British CEO</span>
                <span className="rounded bg-white/5 px-2 py-0.5">Movie Trailer</span>
                <span className="rounded bg-white/5 px-2 py-0.5">Hindi Storyteller</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowDesign(true)}
            className="inline-flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
          >
            Create new
          </button>
        </div>
      </div>

      {showDesign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#121218] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Design a Custom Voice</h2>
              <button
                type="button"
                onClick={() => setShowDesign(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleDesignSubmit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Voice Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. British CEO Narrator"
                  className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Language</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  >
                    <option value="en">English</option>
                    <option value="en-in">English (India)</option>
                    <option value="hi">Hindi</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Accent</label>
                  <select
                    value={accent}
                    onChange={(e) => setAccent(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  >
                    <option value="British">British</option>
                    <option value="American">American</option>
                    <option value="Indian">Indian</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Gender</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Tone / Emotion</label>
                  <select
                    value={emotion}
                    onChange={(e) => setEmotion(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  >
                    <option value="serious">Serious</option>
                    <option value="warm">Warm</option>
                    <option value="calm">Calm</option>
                    <option value="cheerful">Cheerful</option>
                    <option value="excited">Energetic</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Character Prompt</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Preview Script</label>
                <textarea
                  rows={2}
                  value={previewText}
                  onChange={(e) => setPreviewText(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                />
              </div>

              {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDesign(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || !name.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                >
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Design &amp; Save Voice</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
