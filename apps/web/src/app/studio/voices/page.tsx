"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  Flame,
  Loader2,
  Mic,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";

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
  sampleAudioUrl: string | null;
  qualityScore: number | null;
  consentVerified: boolean;
  tags: string[];
}

interface SampleAnalysis {
  valid: boolean;
  quality_score: number;
  duration_sec: number;
  rms_db: number;
  peak_db: number;
  snr_db: number;
  issues: string[];
  summary: string;
}

const USE_CASE_PILLS = [
  { id: "", label: "All Categories" },
  { id: "conversational", label: "Conversational" },
  { id: "narration", label: "Narration" },
  { id: "characters", label: "Characters" },
  { id: "social-media", label: "Social Media" },
  { id: "educational", label: "Educational" },
  { id: "advertisement", label: "Advertisement" },
  { id: "audiobook", label: "Audiobook" },
  { id: "news", label: "News" },
];

interface SampleCapturePanelProps {
  file: File | null;
  analyzing: boolean;
  analysis: SampleAnalysis | null;
  recording: boolean;
  recordSeconds: number;
  onSelectFile: (file: File) => void;
  onStartRecord: () => void;
  onStopRecord: () => void;
  uploadLabel?: string;
}

function SampleCapturePanel({
  file,
  analyzing,
  analysis,
  recording,
  recordSeconds,
  onSelectFile,
  onStartRecord,
  onStopRecord,
  uploadLabel = "Upload Audio Sample (WAV/MP3/M4A)",
}: SampleCapturePanelProps) {
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-dashed border-white/15 bg-[#09090d] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10">
            <Upload className="h-4 w-4 text-indigo-400" />
            <span>{uploadLabel}</span>
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onSelectFile(f);
              }}
            />
          </label>

          {!recording ? (
            <button
              type="button"
              onClick={onStartRecord}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25"
            >
              <Mic className="h-4 w-4" />
              <span>Record Mic Sample</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStopRecord}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Square className="h-3.5 w-3.5" />
              <span>Stop ({recordSeconds}s)</span>
            </button>
          )}
        </div>

        {file && (
          <p className="mt-2.5 text-xs text-zinc-400">
            Selected: <span className="text-zinc-200">{file.name}</span> (
            {Math.round(file.size / 1024)} KB)
          </p>
        )}
      </div>

      {analyzing && (
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-xs text-zinc-300">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          <span>Validating duration, SNR, clipping, and loudness with FFmpeg...</span>
        </div>
      )}

      {analysis && (
        <div
          className={`rounded-xl border p-3.5 text-xs ${
            analysis.valid
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-amber-500/30 bg-amber-500/10 text-amber-200"
          }`}
        >
          <div className="flex items-center justify-between font-semibold">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              {analysis.summary}
            </span>
            <span>Quality: {analysis.quality_score}/100</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] opacity-90">
            <span>Duration: {analysis.duration_sec}s</span>
            <span>SNR: {analysis.snr_db} dB</span>
            <span>RMS: {analysis.rms_db} dBFS</span>
          </div>
          {analysis.issues.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px]">
              {analysis.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export default function VoicesPage() {
  const [voices, setVoices] = useState<VoiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"explore" | "my">("explore");
  const [search, setSearch] = useState("");
  const [language, setLanguage] = useState("");
  const [gender, setGender] = useState("");
  const [accent, setAccent] = useState("");
  const [useCase, setUseCase] = useState("");

  // Bottom Preview Bar state
  const [previewVoice, setPreviewVoice] = useState<VoiceItem | null>(null);
  const [customPreviewText, setCustomPreviewText] = useState("");
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Shared sample capture state (for Edit Voice modal)
  const [sampleFile, setSampleFile] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<SampleAnalysis | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Quick Clone Modal
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [cloneName, setCloneName] = useState("");
  const [cloneDesc, setCloneDesc] = useState("");
  const [cloneLanguage, setCloneLanguage] = useState("multilingual");
  const [cloneGender, setCloneGender] = useState("male");
  const [cloneUseCase, setCloneUseCase] = useState("conversational");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Edit Custom Voice Modal
  const [editingVoice, setEditingVoice] = useState<VoiceItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editLanguage, setEditLanguage] = useState("multilingual");
  const [editGender, setEditGender] = useState("male");
  const [editUseCase, setEditUseCase] = useState("conversational");
  const [sampleMode, setSampleMode] = useState<"append" | "replace">("append");
  const [savingEdit, setSavingEdit] = useState(false);

  const resetSampleState = () => {
    setSampleFile(null);
    setAnalysis(null);
    setModalError(null);
    if (recording) {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      mediaRecorderRef.current?.stop();
      setRecording(false);
    }
  };

  const fetchVoices = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (language) params.set("language", language);
      if (gender) params.set("gender", gender);
      if (accent) params.set("accent", accent);
      if (useCase) params.set("useCase", useCase);
      if (activeTab === "my") params.set("scope", "custom");

      const resp = await fetch(`/api/voices?${params.toString()}`, { cache: "no-store" });
      const data = await resp.json();
      setVoices(data.voices || []);
    } finally {
      setLoading(false);
    }
  }, [search, language, gender, accent, useCase, activeTab]);

  useEffect(() => {
    fetchVoices();
  }, [fetchVoices]);

  const trendingVoices = useMemo(
    () =>
      voices.filter(
        (v) => !v.isCustom && Array.isArray(v.tags) && v.tags.includes("trending")
      ),
    [voices]
  );

  const showTrendingStrip =
    activeTab === "explore" && !search && !language && !gender && !accent && !useCase && trendingVoices.length > 0;

  const handlePreview = async (voice: VoiceItem, overrideText?: string) => {
    setPreviewVoice(voice);
    setPreviewLoadingId(voice.id);
    const spokenText = (overrideText ?? customPreviewText).trim() || voice.previewText;
    try {
      const resp = await fetch("/api/tts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voiceId: voice.id,
          text: spokenText,
          demoPlayground: !voice.isCustom,
        }),
      });
      const data = await resp.json();
      const src = data.audioDataUrl || data.generation?.audioUrl;
      if (src) {
        setPreviewSrc(src);
        if (!previewAudioRef.current) {
          previewAudioRef.current = new Audio();
        }
        previewAudioRef.current.src = src;
        previewAudioRef.current.onended = () => setIsPlaying(false);
        await previewAudioRef.current.play();
        setIsPlaying(true);
        window.dispatchEvent(new Event("vox-credits-updated"));
      }
    } catch {
      setIsPlaying(false);
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const toggleBottomPlay = async () => {
    if (!previewAudioRef.current || !previewSrc) {
      if (previewVoice) await handlePreview(previewVoice);
      return;
    }
    if (isPlaying) {
      previewAudioRef.current.pause();
      setIsPlaying(false);
    } else {
      await previewAudioRef.current.play();
      setIsPlaying(true);
    }
  };

  const runSampleAnalysis = async (file: File) => {
    setSampleFile(file);
    setAnalyzing(true);
    setAnalysis(null);
    setModalError(null);
    try {
      const form = new FormData();
      form.append("action", "analyze");
      form.append("file", file);
      const resp = await fetch("/api/voices/clone", { method: "POST", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Analysis failed");
      setAnalysis(data.analysis);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not analyze audio sample");
    } finally {
      setAnalyzing(false);
    }
  };

  const startRecording = async () => {
    setModalError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        const recordedFile = new File([blob], "recorded-sample.webm", { type: blob.type });
        runSampleAnalysis(recordedFile);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setModalError("Microphone access denied or unavailable. Please upload an audio file instead.");
    }
  };

  const stopRecording = () => {
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    mediaRecorderRef.current?.stop();
    setRecording(false);
  };

  const openEditModal = (voice: VoiceItem) => {
    resetSampleState();
    setEditingVoice(voice);
    setEditName(voice.name);
    setEditDesc(voice.description);
    setEditLanguage(voice.language);
    setEditGender(voice.gender);
    setEditUseCase(voice.useCase);
    setSampleMode("append");
  };

  const handleCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sampleFile) return;
    setCloning(true);
    setModalError(null);
    try {
      const form = new FormData();
      form.append("action", "clone");
      form.append("file", sampleFile);
      form.append("name", cloneName);
      form.append("description", cloneDesc);
      form.append("language", cloneLanguage);
      form.append("gender", cloneGender);
      form.append("useCase", cloneUseCase);
      form.append("consentAccepted", String(consentAccepted));

      const resp = await fetch("/api/voices/clone", { method: "POST", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Cloning failed");

      setShowCloneModal(false);
      resetSampleState();
      await fetchVoices();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to save cloned voice");
    } finally {
      setCloning(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVoice) return;
    setSavingEdit(true);
    setModalError(null);
    try {
      const form = new FormData();
      form.append("name", editName);
      form.append("description", editDesc);
      form.append("language", editLanguage);
      form.append("gender", editGender);
      form.append("useCase", editUseCase);
      form.append("sampleMode", sampleMode);
      if (sampleFile) form.append("file", sampleFile);

      const resp = await fetch(`/api/voices/${editingVoice.id}`, { method: "PATCH", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not update voice");

      setEditingVoice(null);
      resetSampleState();
      await fetchVoices();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to update voice");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteVoice = async () => {
    if (!editingVoice) return;
    setSavingEdit(true);
    setModalError(null);
    try {
      const resp = await fetch(`/api/voices/${editingVoice.id}`, { method: "DELETE" });
      if (!resp.ok) {
        const data = await resp.json();
        throw new Error(data.error || "Could not delete voice");
      }
      setEditingVoice(null);
      resetSampleState();
      await fetchVoices();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setSavingEdit(false);
    }
  };

  const renderVoiceCard = (voice: VoiceItem) => (
    <div
      key={voice.id}
      className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#111116] p-5 transition hover:border-indigo-500/40"
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-white">{voice.name}</h3>
              {voice.isCustom && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  Cloned
                </span>
              )}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              {voice.languageLabel} • {voice.accent} • {voice.gender}
            </div>
          </div>
          <span className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] capitalize text-zinc-300">
            {voice.useCase.replace("-", " ")}
          </span>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-zinc-400">{voice.description}</p>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handlePreview(voice)}
            disabled={previewLoadingId === voice.id}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-60"
          >
            {previewLoadingId === voice.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
            ) : (
              <Play className="h-3.5 w-3.5 text-indigo-400" />
            )}
            <span>{previewLoadingId === voice.id ? "Loading..." : "Preview"}</span>
          </button>

          {voice.isCustom && (
            <button
              type="button"
              onClick={() => openEditModal(voice)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
              title="Edit voice or record more samples"
            >
              <Pencil className="h-3.5 w-3.5 text-zinc-400" />
              <span>Edit</span>
            </button>
          )}
        </div>

        <Link
          href={`/studio?voiceId=${encodeURIComponent(voice.id)}`}
          className="rounded-lg bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-300 transition hover:bg-indigo-500/25"
        >
          Use in Studio →
        </Link>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-24">
      {/* Header + Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Voices</h1>
          <div className="mt-2 flex items-center gap-4 border-b border-white/10 text-sm">
            <button
              type="button"
              onClick={() => setActiveTab("explore")}
              className={`pb-2 font-medium transition ${
                activeTab === "explore"
                  ? "border-b-2 border-indigo-400 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Explore Library ({voices.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("my")}
              className={`pb-2 font-medium transition ${
                activeTab === "my"
                  ? "border-b-2 border-indigo-400 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              My Voices
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/studio/voice-creation/instant"
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200"
          >
            <Plus className="h-4 w-4" />
            <span>Create Voice</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              resetSampleState();
              setShowCloneModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
          >
            <span>Quick Clone</span>
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="space-y-3 rounded-2xl border border-white/10 bg-[#111116] p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search library voices..."
              className="w-full rounded-xl border border-white/10 bg-[#09090d] py-2 pl-9 pr-3 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-zinc-200"
          >
            <option value="">All Languages</option>
            <option value="hi">Hindi</option>
            <option value="multilingual">Multilingual (EN + HI)</option>
            <option value="en-in">English (India)</option>
            <option value="en">English</option>
          </select>

          <select
            value={gender}
            onChange={(e) => setGender(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-zinc-200"
          >
            <option value="">All Genders</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>

          <select
            value={accent}
            onChange={(e) => setAccent(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-zinc-200"
          >
            <option value="">All Accents</option>
            <option value="Indian">Indian</option>
            <option value="American">American</option>
            <option value="British">British</option>
            <option value="Australian">Australian</option>
            <option value="Canadian">Canadian</option>
            <option value="Custom">Custom</option>
          </select>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {USE_CASE_PILLS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setUseCase(cat.id)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                useCase === cat.id
                  ? "border-indigo-500/60 bg-indigo-500/20 text-white"
                  : "border-white/10 bg-[#09090d] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Trending Strip */}
      {showTrendingStrip && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Flame className="h-4 w-4 text-amber-400" />
            <span>Trending Hindi &amp; Multilingual Voices</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {trendingVoices.slice(0, 6).map((v) => (
              <div
                key={`trend_${v.id}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#111116] p-3.5 hover:border-indigo-500/40"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-white">{v.name}</div>
                  <div className="truncate text-[11px] text-zinc-400">
                    {v.useCase.replace("-", " ")} • {v.languageLabel}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handlePreview(v)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500 hover:text-white"
                    title="Preview voice"
                  >
                    {previewLoadingId === v.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <Link
                    href={`/studio?voiceId=${encodeURIComponent(v.id)}`}
                    className="rounded-lg bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
                  >
                    Use
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Catalog Grid */}
      {loading ? (
        <div className="rounded-2xl border border-white/10 bg-[#111116] p-8 text-center text-sm text-zinc-400">
          Loading voices...
        </div>
      ) : voices.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#111116] p-8 text-center text-sm text-zinc-400">
          No voices match those filters.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {voices.map(renderVoiceCard)}
        </div>
      )}

      {/* Bottom Sticky Custom Preview Bar */}
      {previewVoice && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/15 bg-[#111118]/95 px-4 py-3 backdrop-blur-md md:left-64">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={toggleBottomPlay}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white hover:bg-indigo-400"
            >
              {previewLoadingId === previewVoice.id ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4 translate-x-0.5" />
              )}
            </button>

            <div className="min-w-[130px]">
              <div className="text-xs font-semibold text-white">{previewVoice.name}</div>
              <div className="text-[11px] text-zinc-400">{previewVoice.languageLabel}</div>
            </div>

            <input
              type="text"
              value={customPreviewText}
              onChange={(e) => setCustomPreviewText(e.target.value)}
              placeholder="Enter custom English or Hindi text to preview..."
              className="min-w-[200px] flex-1 rounded-xl border border-white/10 bg-[#09090d] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
            />

            <button
              type="button"
              onClick={() => handlePreview(previewVoice, customPreviewText)}
              disabled={previewLoadingId !== null}
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
            >
              Preview Text
            </button>

            {previewSrc && (
              <a
                href={previewSrc.startsWith("data:") ? previewSrc : `${previewSrc}?download=1`}
                download={`preview-${previewVoice.id}.mp3`}
                className="rounded-lg border border-white/10 p-1.5 text-zinc-300 hover:bg-white/10"
                title="Download preview"
              >
                <Download className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Quick Clone Modal */}
      {showCloneModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/15 bg-[#121218] p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">Instant Voice Cloning</h2>
                <p className="text-xs text-zinc-400">
                  Tip: Record 10–30s clearly (or open Create Voice for multi-file up to 3 mins).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCloneModal(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCloneSubmit} className="space-y-4">
              <SampleCapturePanel
                file={sampleFile}
                analyzing={analyzing}
                analysis={analysis}
                recording={recording}
                recordSeconds={recordSeconds}
                onSelectFile={runSampleAnalysis}
                onStartRecord={startRecording}
                onStopRecord={stopRecording}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Voice Name</label>
                  <input
                    type="text"
                    required
                    value={cloneName}
                    onChange={(e) => setCloneName(e.target.value)}
                    placeholder="e.g. Deepak Studio"
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Language</label>
                  <select
                    value={cloneLanguage}
                    onChange={(e) => setCloneLanguage(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  >
                    <option value="multilingual">Multilingual (English + Hindi)</option>
                    <option value="hi">Hindi</option>
                    <option value="en-in">English (India)</option>
                    <option value="en">English</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Gender</label>
                  <select
                    value={cloneGender}
                    onChange={(e) => setCloneGender(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  >
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Use Case</label>
                  <select
                    value={cloneUseCase}
                    onChange={(e) => setCloneUseCase(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  >
                    <option value="conversational">Conversational</option>
                    <option value="narration">Narration</option>
                    <option value="educational">Educational</option>
                  </select>
                </div>
              </div>

              <input
                type="text"
                value={cloneDesc}
                onChange={(e) => setCloneDesc(e.target.value)}
                placeholder="Description (optional)"
                className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
              />

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 accent-indigo-500"
                />
                <span>
                  <strong className="inline-flex items-center gap-1 text-white">
                    <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" />
                    Consent Verification:
                  </strong>{" "}
                  I confirm that this voice sample belongs to me or I have explicit permission from
                  the speaker.
                </span>
              </label>

              {modalError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
                  {modalError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCloneModal(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    cloning || !sampleFile || !analysis?.valid || !consentAccepted || !cloneName.trim()
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                >
                  {cloning && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Custom Voice</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Custom Voice Modal */}
      {editingVoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/15 bg-[#121218] p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">Edit Voice: {editingVoice.name}</h2>
                <p className="text-xs text-zinc-400">
                  Update details or record/upload additional Hindi &amp; English voice samples.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingVoice(null)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4">
              {editingVoice.sampleAudioUrl && (
                <div className="rounded-xl border border-white/10 bg-[#09090d] p-3">
                  <div className="mb-1.5 text-xs font-medium text-zinc-400">
                    Current Reference Recording
                  </div>
                  <audio controls src={editingVoice.sampleAudioUrl} className="h-9 w-full" />
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Voice Name</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Language</label>
                  <select
                    value={editLanguage}
                    onChange={(e) => setEditLanguage(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  >
                    <option value="multilingual">Multilingual (English + Hindi)</option>
                    <option value="hi">Hindi</option>
                    <option value="en-in">English (India)</option>
                    <option value="en">English</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Gender</label>
                  <select
                    value={editGender}
                    onChange={(e) => setEditGender(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  >
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Use Case</label>
                  <select
                    value={editUseCase}
                    onChange={(e) => setEditUseCase(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
                  >
                    <option value="conversational">Conversational</option>
                    <option value="narration">Narration</option>
                    <option value="educational">Educational</option>
                  </select>
                </div>
              </div>

              <input
                type="text"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
              />

              <div className="space-y-2 border-t border-white/10 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-300">
                    Add or Replace Voice Sample (Optional)
                  </span>
                  <div className="flex gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setSampleMode("append")}
                      className={`rounded-lg px-2.5 py-1 ${
                        sampleMode === "append"
                          ? "bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/50"
                          : "bg-white/5 text-zinc-400"
                      }`}
                    >
                      Append to Existing
                    </button>
                    <button
                      type="button"
                      onClick={() => setSampleMode("replace")}
                      className={`rounded-lg px-2.5 py-1 ${
                        sampleMode === "replace"
                          ? "bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/50"
                          : "bg-white/5 text-zinc-400"
                      }`}
                    >
                      Replace Sample
                    </button>
                  </div>
                </div>

                <SampleCapturePanel
                  file={sampleFile}
                  analyzing={analyzing}
                  analysis={analysis}
                  recording={recording}
                  recordSeconds={recordSeconds}
                  onSelectFile={runSampleAnalysis}
                  onStartRecord={startRecording}
                  onStopRecord={stopRecording}
                  uploadLabel="Upload Extra Sample (WAV/MP3/M4A)"
                />
              </div>

              {modalError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
                  {modalError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleDeleteVoice}
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Voice</span>
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingVoice(null)}
                    className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit || !editName.trim() || (sampleFile !== null && !analysis?.valid)}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                  >
                    {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Save Changes</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
