"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Clapperboard, Eye, Loader2, Music2, Plus, SlidersHorizontal, Sparkles, Trash2, Users, Wand2 } from "lucide-react";
import { WaveformPlayer } from "@/components/WaveformPlayer";
import { parseDirectedScript } from "@/lib/script-director";
import { EMOTION_OPTIONS, STUDIO_MAX_CHARS } from "@/lib/tts-constants";

interface VoiceItem {
  id: string;
  name: string;
  description: string;
  language: string;
  languageLabel: string;
  accent: string;
  gender: string;
  useCase: string;
  isCustom: boolean;
  previewText: string;
}

interface GenerationResult {
  id: string;
  voiceName: string;
  format: "mp3" | "wav";
  audioUrl: string;
  durationMs: number;
  waveformPeaks: number[];
  providerUsed: string;
  creditsUsed: number;
}

interface SpeakerBlock {
  id: string;
  voiceId: string;
  text: string;
  emotion: string;
}

const QUICK_STARTERS = [
  {
    label: "Command the room",
    emotion: "serious",
    text: "Listen closely. Everything you are about to hear changes how teams build voice-enabled products.",
  },
  {
    label: "Narrate a mystery",
    emotion: "calm",
    text: "At midnight, the lights along the corridor flickered once—and every studio monitor fell completely silent.",
  },
  {
    label: "Hindi welcome",
    emotion: "warm",
    text: "नमस्ते दोस्तों! VoxStudio में आपका स्वागत है, जहाँ आपकी कहानी को मिलती है एक प्राकृतिक आवाज़।",
  },
  {
    label: "Hindi Cinematic + BGM",
    emotion: "neutral",
    text: [
      "Chapter 10 – Final Verdict: क्या 2030 तक Robots इंसानों की जगह ले लेंगे?",
      "12:40 – 13:40 | POWERFUL CONCLUSION",
      "",
      "Background Music",
      "धीरे-धीरे Emotional और Inspirational Cinematic Music शुरू करें।",
      "",
      "Voiceover – Deep, Emotional Tone",
      "",
      "तो दोस्तों...",
      "क्या 2030 तक Robots इंसानों की जगह ले लेंगे?",
      "मेरा जवाब है – पूरी तरह नहीं।",
      "लेकिन इंसानों के काम करने का तरीका ज़रूर बदल जाएगा।",
    ].join("\n"),
  },
  {
    label: "Cheerful promo",
    emotion: "cheerful",
    text: "Ready to launch your next podcast or product demo? Create studio-grade speech in seconds!",
  },
];

function StudioSpeechInner() {
  const searchParams = useSearchParams();
  const [voices, setVoices] = useState<VoiceItem[]>([]);
  const [voiceId, setVoiceId] = useState("aria-en");
  const [speechLanguage, setSpeechLanguage] = useState("auto");
  const [text, setText] = useState(
    "Welcome to VoxStudio. Adjust speed, stability, and emotion controls, then generate broadcast-normalized speech."
  );

  // Multi-speaker mode
  const [multiSpeaker, setMultiSpeaker] = useState(false);
  const [speakers, setSpeakers] = useState<SpeakerBlock[]>([
    { id: "s1", voiceId: "aria-en", text: "Welcome to VoxStudio! Let's hear two voices in dialogue.", emotion: "warm" },
    { id: "s2", voiceId: "andrew-en", text: "Sounds crisp! You can even mix English and Hindi lines together.", emotion: "cheerful" },
  ]);

  const [format, setFormat] = useState<"mp3" | "wav">("mp3");
  const [speed, setSpeed] = useState(1.0);
  const [stability, setStability] = useState(0.5);
  const [similarity, setSimilarity] = useState(0.75);
  const [style, setStyle] = useState(0.25);
  const [emotion, setEmotion] = useState("neutral");
  const [loading, setLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GenerationResult | null>(null);

  // Script Director mode (voiceover tone cues, chapters/timestamps stripping, auto-BGM mixing)
  const [parseDirections, setParseDirections] = useState(true);
  const [directorInstruction, setDirectorInstruction] = useState("");
  const [mixBgm, setMixBgm] = useState(true);
  const [bgmVolume, setBgmVolume] = useState(0.2);
  const [showSpokenPreview, setShowSpokenPreview] = useState(false);

  useEffect(() => {
    if (!loading) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [loading]);

  useEffect(() => {
    const paramVoice = searchParams.get("voiceId");
    const paramText = searchParams.get("text");
    if (paramVoice) setVoiceId(paramVoice);
    if (paramText) setText(paramText);

    fetch("/api/voices")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.voices) && d.voices.length > 0) {
          setVoices(d.voices);
        }
      })
      .catch(() => {});
  }, [searchParams]);

  const selectedVoice = voices.find((v) => v.id === voiceId);
  const directedAnalysis = useMemo(
    () => parseDirectedScript(text, directorInstruction),
    [text, directorInstruction]
  );
  const effectiveSpokenChars =
    !multiSpeaker && parseDirections
      ? directedAnalysis.spokenText.trim().length
      : text.trim().length;
  const hasBgmCue = !multiSpeaker && parseDirections && Boolean(directedAnalysis.musicDirection);
  const totalChars = multiSpeaker
    ? speakers.reduce((acc, s) => acc + s.text.trim().length, 0)
    : effectiveSpokenChars + (hasBgmCue && mixBgm ? 50 : 0);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = multiSpeaker
        ? await fetch("/api/tools/run", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tool: "tts_multi", blocks: speakers }),
          })
        : await fetch("/api/tts/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              voiceId,
              text,
              language: speechLanguage,
              format,
              speed,
              stability,
              similarity,
              style,
              emotion,
              parseDirections,
              directorInstruction,
              includeBackgroundMusic: hasBgmCue && mixBgm,
              musicPrompt: directedAnalysis.musicDirection || undefined,
              musicFadeIn: directedAnalysis.musicFadeIn,
              musicVolume: bgmVolume,
            }),
          });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Speech generation failed");
      }

      setResult(data.generation);
      window.dispatchEvent(new Event("vox-credits-updated"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to synthesize speech");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Text to Speech</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Synthesize natural English &amp; Hindi speech or multi-speaker dialogue up to 50,000
            characters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMultiSpeaker((m) => !m)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
              multiSpeaker
                ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-200"
                : "border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>{multiSpeaker ? "Single Speaker Mode" : "+ Add Speaker (Dialogue)"}</span>
          </button>

          {selectedVoice && !multiSpeaker && (
            <button
              type="button"
              onClick={() => setText(selectedVoice.previewText)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              <span>Load {selectedVoice.name}&apos;s sample</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Script Editor */}
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-2xl border border-white/10 bg-[#111116] p-5">
            <div className="mb-3 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {multiSpeaker ? "Multi-Speaker Dialogue" : "Script Editor"}
              </label>
              <span className="text-xs tabular-nums text-zinc-400">
                {totalChars.toLocaleString()} / {STUDIO_MAX_CHARS.toLocaleString()} credits
                {totalChars > 0 && (
                  <span className="ml-2 text-zinc-500">
                    (~{Math.max(0.1, totalChars / 900).toFixed(1)} min audio)
                  </span>
                )}
              </span>
            </div>

            {!multiSpeaker ? (
              <>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value.slice(0, STUDIO_MAX_CHARS))}
                  rows={9}
                  placeholder="Write or paste your narration, or a formatted script with Chapter headers, Background Music, and Voiceover tone cues..."
                  className="w-full resize-none rounded-xl border border-white/10 bg-[#09090d] p-4 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
                />

                <div className="mt-3 rounded-xl border border-white/10 bg-[#09090d] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                      <Clapperboard className="h-3.5 w-3.5" />
                      <span>Director Instruction (Optional — Tone &amp; Background Music)</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-300">
                      <input
                        type="checkbox"
                        checked={parseDirections}
                        onChange={(e) => setParseDirections(e.target.checked)}
                        className="rounded border-white/20 bg-zinc-900 accent-indigo-500"
                      />
                      <span>Skip reading cues aloud</span>
                    </label>
                  </div>
                  <input
                    type="text"
                    value={directorInstruction}
                    onChange={(e) => setDirectorInstruction(e.target.value)}
                    placeholder="e.g. Deep, Emotional Tone | धीरे-धीरे Emotional और Inspirational Cinematic Music शुरू करें"
                    className="mt-2 w-full rounded-lg border border-white/10 bg-[#111116] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                {parseDirections && directedAnalysis.hasDirections && (
                  <div className="mt-3 space-y-2 rounded-xl border border-indigo-500/30 bg-indigo-500/[0.07] p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-200">
                          Script Director Active
                        </span>
                        {directedAnalysis.strippedLines.length > 0 && (
                          <span className="text-zinc-300">
                            Skipped {directedAnalysis.strippedLines.length} header/cue line(s)
                          </span>
                        )}
                        {directedAnalysis.detectedEmotion && (
                          <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-200">
                            Tone →{" "}
                            {EMOTION_OPTIONS.find((o) => o.id === directedAnalysis.detectedEmotion)
                              ?.label || directedAnalysis.detectedEmotion}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowSpokenPreview((s) => !s)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-300 hover:text-indigo-200"
                      >
                        <Eye className="h-3 w-3" />
                        <span>{showSpokenPreview ? "Hide spoken text" : "Preview spoken text"}</span>
                      </button>
                    </div>

                    {directedAnalysis.musicDirection && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#09090d]/80 px-3 py-2">
                        <div className="flex items-start gap-2">
                          <Music2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                          <div>
                            <div className="text-[11px] font-medium text-amber-200">
                              BGM Cue Detected{directedAnalysis.musicFadeIn ? " (Slow Fade-In)" : ""}
                            </div>
                            <div className="text-[11px] text-zinc-400">
                              {directedAnalysis.musicDirection}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-200">
                            <input
                              type="checkbox"
                              checked={mixBgm}
                              onChange={(e) => setMixBgm(e.target.checked)}
                              className="rounded border-white/20 bg-zinc-900 accent-amber-400"
                            />
                            <span>Mix BGM (+50 credits)</span>
                          </label>
                          {mixBgm && (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-zinc-400">
                                Vol {Math.round(bgmVolume * 100)}%
                              </span>
                              <input
                                type="range"
                                min={0.1}
                                max={0.35}
                                step={0.02}
                                value={bgmVolume}
                                onChange={(e) => setBgmVolume(Number(e.target.value))}
                                className="w-20 accent-amber-400"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {showSpokenPreview && (
                      <div className="rounded-lg border border-white/10 bg-[#09090d] p-2.5 text-[11px] leading-relaxed text-zinc-300">
                        <div className="mb-1 font-semibold text-zinc-400">
                          Only these lines will be spoken aloud ({effectiveSpokenChars} chars):
                        </div>
                        <pre className="whitespace-pre-wrap font-sans">
                          {directedAnalysis.spokenText || "(No spoken dialogue lines detected yet)"}
                        </pre>
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {QUICK_STARTERS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setText(preset.text);
                        setEmotion(preset.emotion);
                      }}
                      className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/10"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="space-y-3">
                {speakers.map((blk, idx) => (
                  <div
                    key={blk.id}
                    className="space-y-2 rounded-xl border border-white/10 bg-[#09090d] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-indigo-300">
                          Line {idx + 1}
                        </span>
                        <select
                          value={blk.voiceId}
                          onChange={(e) =>
                            setSpeakers((prev) =>
                              prev.map((s) =>
                                s.id === blk.id ? { ...s, voiceId: e.target.value } : s
                              )
                            )
                          }
                          className="rounded-lg border border-white/10 bg-[#111116] px-2.5 py-1 text-xs text-white"
                        >
                          {voices.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name} ({v.languageLabel})
                            </option>
                          ))}
                        </select>
                        <select
                          value={blk.emotion}
                          onChange={(e) =>
                            setSpeakers((prev) =>
                              prev.map((s) =>
                                s.id === blk.id ? { ...s, emotion: e.target.value } : s
                              )
                            )
                          }
                          className="rounded-lg border border-white/10 bg-[#111116] px-2 py-1 text-xs text-zinc-300"
                        >
                          {EMOTION_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {speakers.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSpeakers((prev) => prev.filter((s) => s.id !== blk.id))
                          }
                          className="rounded p-1 text-zinc-500 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={blk.text}
                      onChange={(e) =>
                        setSpeakers((prev) =>
                          prev.map((s) => (s.id === blk.id ? { ...s, text: e.target.value } : s))
                        )
                      }
                      placeholder="Enter speaker line..."
                      className="w-full resize-none rounded-lg border border-white/10 bg-[#111116] p-2.5 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setSpeakers((prev) => [
                      ...prev,
                      {
                        id: `s_${Date.now()}`,
                        voiceId: voices[prev.length % Math.max(1, voices.length)]?.id || "aria-en",
                        text: "",
                        emotion: "neutral",
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-white/15 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Speaker Line</span>
                </button>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-400">Format:</span>
                {(["mp3", "wav"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    disabled={multiSpeaker && fmt === "wav"}
                    onClick={() => setFormat(fmt)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold uppercase transition ${
                      format === fmt
                        ? "bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/50"
                        : "bg-white/5 text-zinc-400 hover:text-zinc-200"
                    } disabled:opacity-40`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleGenerate}
                disabled={loading || totalChars === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wand2 className="h-4 w-4" />
                )}
                <span>{loading ? `Generating... (${elapsedSec}s)` : "Generate Speech"}</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              <span>{error}</span>
              {error.toLowerCase().includes("insufficient credits") && (
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Link
                    href="/studio/billing"
                    className="rounded-lg bg-white/10 px-2.5 py-1 text-white hover:bg-white/20"
                  >
                    Top Up in Billing →
                  </Link>
                  <Link
                    href="/studio/admin"
                    className="rounded-lg bg-indigo-500/30 px-2.5 py-1 text-indigo-100 hover:bg-indigo-500/40"
                  >
                    Admin Token Manager →
                  </Link>
                </div>
              )}
            </div>
          )}

          {result && (
            <WaveformPlayer
              src={result.audioUrl}
              peaks={result.waveformPeaks}
              durationMs={result.durationMs}
              title={`${result.voiceName} • ${result.format.toUpperCase()}`}
              subtitle={`${result.creditsUsed} credits • Engine: ${result.providerUsed}`}
              downloadName={`voxstudio-${result.id}.${result.format}`}
              autoPlay
            />
          )}
        </div>

        {/* Voice & Controls Panel */}
        <div className="space-y-4 rounded-2xl border border-white/10 bg-[#111116] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-400" />
            <span>Voice &amp; Delivery Settings</span>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Voice</label>
            <select
              value={voiceId}
              disabled={multiSpeaker}
              onChange={(e) => setVoiceId(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none disabled:opacity-50"
            >
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.isCustom ? "[Cloned] " : ""}
                  {v.name} — {v.languageLabel} ({v.accent})
                </option>
              ))}
            </select>
            {selectedVoice && !multiSpeaker && (
              <p className="mt-1.5 text-xs text-zinc-400">{selectedVoice.description}</p>
            )}
            {selectedVoice?.isCustom && !multiSpeaker && (
              <div className="mt-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                Using your cloned voice reference sample (supports English, Hindi &amp; Hinglish).
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Speech Language
            </label>
            <select
              value={speechLanguage}
              onChange={(e) => setSpeechLanguage(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
            >
              <option value="auto">Auto (Detect EN / HI from script)</option>
              <option value="en">English</option>
              <option value="en-in">English (India)</option>
              <option value="hi">Hindi (हिन्दी / Hinglish)</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Emotion / Tone</label>
            <select
              value={emotion}
              onChange={(e) => setEmotion(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
            >
              {EMOTION_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-zinc-300">Speed</span>
              <span className="tabular-nums text-zinc-400">{speed.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-zinc-300">Stability</span>
              <span className="tabular-nums text-zinc-400">{Math.round(stability * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={stability}
              onChange={(e) => setStability(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-zinc-300">Similarity Boost</span>
              <span className="tabular-nums text-zinc-400">{Math.round(similarity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={similarity}
              onChange={(e) => setSimilarity(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-zinc-300">Style Exaggeration</span>
              <span className="tabular-nums text-zinc-400">{Math.round(style * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={style}
              onChange={(e) => setStyle(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function StudioSpeechPage() {
  return (
    <Suspense fallback={<div className="text-sm text-zinc-400">Loading studio...</div>}>
      <StudioSpeechInner />
    </Suspense>
  );
}
