"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowUp,
  ChevronRight,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  Palette,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCircle2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";

interface MediaJob {
  id: string;
  tool: string;
  title: string;
  prompt: string;
  outputUrl: string | null;
  outputFormat: string;
  durationMs: number;
  metadata: Record<string, unknown>;
  createdAt: string;
}

interface VoiceItem {
  id: string;
  name: string;
  languageLabel: string;
  isCustom: boolean;
}

export default function ImageVideoExplorePage() {
  const [avatars, setAvatars] = useState<MediaJob[]>([]);
  const [brandKits, setBrandKits] = useState<MediaJob[]>([]);
  const [gallery, setGallery] = useState<MediaJob[]>([]);
  const [voices, setVoices] = useState<VoiceItem[]>([]);

  const [search, setSearch] = useState("");
  const [filterModality, setFilterModality] = useState<"all" | "image" | "video" | "lipsync">("all");

  // Bottom Composer state
  const [modality, setModality] = useState<"image" | "video" | "lipsync">("video");
  const [prompt, setPrompt] = useState("");
  const [brandKitId, setBrandKitId] = useState("");
  const [avatarId, setAvatarId] = useState("");
  const [voiceId, setVoiceId] = useState("aria-en");
  const [aspectRatio, setAspectRatio] = useState<"16:9" | "9:16" | "1:1">("16:9");
  const [resolution, setResolution] = useState<"720p" | "1080p">("720p");
  const [durationSec, setDurationSec] = useState<5 | 10>(5);
  const [audioEnabled, setAudioEnabled] = useState(true);

  const [startFrame, setStartFrame] = useState<File | null>(null);
  const [endFrame, setEndFrame] = useState<File | null>(null);
  const [refImage, setRefImage] = useState<File | null>(null);
  const [audioRef, setAudioRef] = useState<File | null>(null);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modals: New Avatar & New Brand Kit
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [avatarName, setAvatarName] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);

  const [showBrandModal, setShowBrandModal] = useState(false);
  const [brandName, setBrandName] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#4f46e5");
  const [accentColor, setAccentColor] = useState("#0f172a");
  const [brandLogo, setBrandLogo] = useState<File | null>(null);

  const loadAll = useCallback(async () => {
    const [vResp, avResp, bkResp, imgResp, vidResp, genVidResp, lipResp] = await Promise.all([
      fetch("/api/voices"),
      fetch("/api/tools/jobs?tool=avatar", { cache: "no-store" }),
      fetch("/api/tools/jobs?tool=brand_kit", { cache: "no-store" }),
      fetch("/api/tools/jobs?tool=image_gen", { cache: "no-store" }),
      fetch("/api/tools/jobs?tool=video_gen", { cache: "no-store" }),
      fetch("/api/tools/jobs?tool=video", { cache: "no-store" }),
      fetch("/api/tools/jobs?tool=lipsync", { cache: "no-store" }),
    ]);

    if (vResp.ok) setVoices((await vResp.json()).voices || []);
    if (avResp.ok) setAvatars((await avResp.json()).jobs || []);
    if (bkResp.ok) setBrandKits((await bkResp.json()).jobs || []);

    const items: MediaJob[] = [];
    for (const resp of [imgResp, vidResp, genVidResp, lipResp]) {
      if (resp.ok) {
        const d = await resp.json();
        items.push(...(d.jobs || []));
      }
    }
    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    setGallery(items);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateAvatar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!avatarFile || !avatarName.trim()) return;
    const form = new FormData();
    form.append("tool", "avatar");
    form.append("name", avatarName.trim());
    form.append("image", avatarFile);
    const resp = await fetch("/api/tools/run", { method: "POST", body: form });
    if (resp.ok) {
      setShowAvatarModal(false);
      setAvatarName("");
      setAvatarFile(null);
      await loadAll();
    }
  };

  const handleCreateBrandKit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brandName.trim()) return;
    const form = new FormData();
    form.append("tool", "brand_kit");
    form.append("name", brandName.trim());
    form.append("primaryColor", primaryColor);
    form.append("accentColor", accentColor);
    if (brandLogo) form.append("logo", brandLogo);
    const resp = await fetch("/api/tools/run", { method: "POST", body: form });
    if (resp.ok) {
      setShowBrandModal(false);
      setBrandName("");
      setBrandLogo(null);
      await loadAll();
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() && !startFrame && !refImage) return;
    setGenerating(true);
    setError(null);
    try {
      const form = new FormData();
      if (modality === "image") {
        form.append("tool", "image_gen");
        form.append("prompt", prompt.trim() || "Studio Visual Card");
        form.append("aspectRatio", aspectRatio);
        if (brandKitId) form.append("brandKitId", brandKitId);
        if (refImage) form.append("refImage", refImage);
      } else {
        form.append("tool", modality === "lipsync" ? "lipsync" : "video_gen");
        form.append("prompt", prompt.trim() || "VoxStudio Video Presentation");
        form.append("durationSec", String(durationSec));
        form.append("aspectRatio", aspectRatio);
        form.append("resolution", resolution);
        form.append("audioEnabled", String(modality === "lipsync" ? true : audioEnabled));
        form.append("voiceId", voiceId);
        if (brandKitId) form.append("brandKitId", brandKitId);
        if (avatarId) form.append("avatarId", avatarId);
        if (startFrame) form.append("startFrame", startFrame);
        if (endFrame) form.append("endFrame", endFrame);
        if (audioRef) form.append("audioRef", audioRef);
      }

      const resp = await fetch("/api/tools/run", { method: "POST", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Generation failed");

      setStartFrame(null);
      setEndFrame(null);
      setRefImage(null);
      setAudioRef(null);
      setPrompt("");
      window.dispatchEvent(new Event("vox-credits-updated"));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate media");
    } finally {
      setGenerating(false);
    }
  };

  const deleteItem = async (id: string) => {
    const resp = await fetch(`/api/tools/jobs?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (resp.ok) await loadAll();
  };

  const visibleGallery = gallery.filter((item) => {
    const mod =
      item.tool === "image_gen"
        ? "image"
        : item.tool === "lipsync"
          ? "lipsync"
          : "video";
    if (filterModality !== "all" && mod !== filterModality) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) || item.prompt.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* Breadcrumb */}
      <div>
        <div className="mb-1 flex items-center gap-1.5 text-xs text-zinc-400">
          <span>Image &amp; Video</span>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="text-zinc-200">Explore</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Image &amp; Video Studio</h1>
      </div>

      {/* Avatars + Brand Kit Shelf */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Avatars Card */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#111116] p-5">
          <div>
            <h2 className="text-sm font-semibold text-white">Avatars</h2>
            <p className="mt-0.5 text-xs text-zinc-400">Keep characters consistent across clips</p>
            <button
              type="button"
              onClick={() => setShowAvatarModal(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Avatar</span>
            </button>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto">
            {avatars.length === 0 ? (
              <div className="flex h-20 w-24 items-center justify-center rounded-xl border border-dashed border-white/15 text-[11px] text-zinc-500">
                No avatars
              </div>
            ) : (
              avatars.map((av) => (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => setAvatarId((prev) => (prev === av.id ? "" : av.id))}
                  className={`group relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border transition ${
                    avatarId === av.id ? "border-indigo-400 ring-2 ring-indigo-500/40" : "border-white/10"
                  }`}
                >
                  {av.outputUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={av.outputUrl} alt={av.title} className="h-full w-full object-cover" />
                  )}
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1 py-0.5 text-[10px] text-white">
                    {av.title}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Brand Kit Card */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#111116] p-5">
          <div>
            <h2 className="text-sm font-semibold text-white">Brand kit</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Add logos &amp; colors to keep generations on-brand
            </p>
            <button
              type="button"
              onClick={() => setShowBrandModal(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create new</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {brandKits.map((bk) => (
              <button
                key={bk.id}
                type="button"
                onClick={() => setBrandKitId((prev) => (prev === bk.id ? "" : bk.id))}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  brandKitId === bk.id
                    ? "border-indigo-400 bg-indigo-500/15 text-white"
                    : "border-white/10 bg-[#09090d] text-zinc-300"
                }`}
              >
                <span
                  className="h-3.5 w-3.5 rounded-full border border-white/20"
                  style={{ backgroundColor: String(bk.metadata?.primaryColor || "#4f46e5") }}
                />
                <span>{bk.title}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Search & Modality Filters */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search images, videos, and lip syncs"
            className="w-full rounded-xl border border-white/10 bg-[#111116] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {(
            [
              { id: "all", label: "All Media" },
              { id: "image", label: "+ Image" },
              { id: "video", label: "+ Video" },
              { id: "lipsync", label: "+ Lip sync" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterModality(f.id)}
              className={`rounded-full border px-3.5 py-1.5 font-medium transition ${
                filterModality === f.id
                  ? "border-indigo-500/60 bg-indigo-500/20 text-white"
                  : "border-white/10 bg-[#111116] text-zinc-400 hover:text-white"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Gallery Grid */}
      {visibleGallery.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#111116] p-10 text-center text-sm text-zinc-400">
          No images or videos rendered yet. Use the composer below to generate your first branded
          visual, motion video, or avatar clip.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleGallery.map((item) => {
            const isImg = item.outputFormat === "png" || item.outputFormat === "jpg";
            return (
              <div
                key={item.id}
                className="overflow-hidden rounded-2xl border border-white/10 bg-[#111116]"
              >
                {item.outputUrl && isImg ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.outputUrl}
                    alt={item.title}
                    className="aspect-video w-full bg-black object-cover"
                  />
                ) : (
                  item.outputUrl && (
                    <video
                      controls
                      src={item.outputUrl}
                      className="aspect-video w-full bg-black object-cover"
                    />
                  )
                )}
                <div className="flex items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-white">{item.title}</div>
                    <div className="text-[11px] uppercase text-zinc-500">
                      {item.tool.replace("_", " ")} • {item.outputFormat}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {item.outputUrl && (
                      <a
                        href={`${item.outputUrl}?download=1`}
                        download={`voxstudio-${item.id}.${item.outputFormat}`}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-300 hover:bg-white/10"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteItem(item.id)}
                      className="rounded-lg p-1.5 text-zinc-500 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Composer Bar */}
      <form
        onSubmit={handleGenerate}
        className="space-y-4 rounded-2xl border border-white/15 bg-[#13131b] p-5 shadow-2xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-xl border border-white/10 bg-[#09090d] p-1 text-xs font-medium">
            {(
              [
                { id: "image", label: "Image", icon: ImageIcon },
                { id: "video", label: "Video", icon: Film },
                { id: "lipsync", label: "Lip sync", icon: Sparkles },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModality(m.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
                    modality === m.id ? "bg-white text-zinc-950" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={brandKitId}
              onChange={(e) => setBrandKitId(e.target.value)}
              className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-1.5 text-zinc-200"
            >
              <option value="">@ Brand Kit (None)</option>
              {brandKits.map((bk) => (
                <option key={bk.id} value={bk.id}>
                  @ {bk.title}
                </option>
              ))}
            </select>

            {modality !== "image" && (
              <select
                value={avatarId}
                onChange={(e) => setAvatarId(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-1.5 text-zinc-200"
              >
                <option value="">@ Avatar (None)</option>
                {avatars.map((av) => (
                  <option key={av.id} value={av.id}>
                    Avatar: {av.title}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Reference Slots */}
        <div className="flex flex-wrap gap-2 text-xs">
          {modality === "image" ? (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-zinc-300 hover:border-indigo-500">
              <ImageIcon className="h-3.5 w-3.5 text-indigo-400" />
              <span>{refImage ? refImage.name : "Image ref"}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setRefImage(e.target.files?.[0] || null)}
              />
            </label>
          ) : (
            <>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-zinc-300 hover:border-indigo-500">
                <ImageIcon className="h-3.5 w-3.5 text-indigo-400" />
                <span>{startFrame ? startFrame.name : "Start frame"}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setStartFrame(e.target.files?.[0] || null)}
                />
              </label>
              {modality === "video" && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-zinc-300 hover:border-indigo-500">
                  <ImageIcon className="h-3.5 w-3.5 text-violet-400" />
                  <span>{endFrame ? endFrame.name : "End frame"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setEndFrame(e.target.files?.[0] || null)}
                  />
                </label>
              )}
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-zinc-300 hover:border-indigo-500">
                <Mic className="h-3.5 w-3.5 text-emerald-400" />
                <span>{audioRef ? audioRef.name : "Audio ref (or auto TTS)"}</span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => setAudioRef(e.target.files?.[0] || null)}
                />
              </label>
              {(audioEnabled || modality === "lipsync") && !audioRef && (
                <select
                  value={voiceId}
                  onChange={(e) => setVoiceId(e.target.value)}
                  className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-zinc-200"
                >
                  {voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      Voice: {v.name}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>

        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={
            modality === "image"
              ? "Describe your branded visual card or headline..."
              : modality === "lipsync"
                ? "Enter the spoken script for your avatar lip-sync clip..."
                : "Describe your video scene or voiceover narration..."
          }
          className="w-full resize-none rounded-xl border border-white/10 bg-[#09090d] p-3 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg border border-white/10 bg-[#09090d] px-2.5 py-1 text-zinc-400">
              FFmpeg Studio
            </span>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as "16:9" | "9:16" | "1:1")}
              className="rounded-lg border border-white/10 bg-[#09090d] px-2.5 py-1 text-zinc-200"
            >
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
            </select>

            {modality !== "image" && (
              <>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as "720p" | "1080p")}
                  className="rounded-lg border border-white/10 bg-[#09090d] px-2.5 py-1 text-zinc-200"
                >
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                </select>
                <select
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value) as 5 | 10)}
                  className="rounded-lg border border-white/10 bg-[#09090d] px-2.5 py-1 text-zinc-200"
                >
                  <option value={5}>5s</option>
                  <option value={10}>10s</option>
                </select>
                <button
                  type="button"
                  onClick={() => setAudioEnabled((a) => !a)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090d] px-2.5 py-1 text-zinc-200"
                >
                  {audioEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  <span>{audioEnabled ? "On" : "Off"}</span>
                </button>
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={generating || (!prompt.trim() && !startFrame && !refImage)}
            className="inline-flex items-center gap-2 rounded-full bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUp className="h-4 w-4" />
            )}
            <span>{generating ? "Rendering..." : "Generate"}</span>
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </form>

      {/* New Avatar Modal */}
      {showAvatarModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121218] p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-bold text-white">
                <UserCircle2 className="h-5 w-5 text-indigo-400" />
                <span>Create Avatar</span>
              </h2>
              <button type="button" onClick={() => setShowAvatarModal(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>
            <form onSubmit={handleCreateAvatar} className="space-y-4">
              <input
                type="text"
                required
                value={avatarName}
                onChange={(e) => setAvatarName(e.target.value)}
                placeholder="Avatar name (e.g. Margarita)"
                className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
              />
              <input
                type="file"
                required
                accept="image/*"
                onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-zinc-300"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-500 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400"
              >
                Save Avatar
              </button>
            </form>
          </div>
        </div>
      )}

      {/* New Brand Kit Modal */}
      {showBrandModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121218] p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-bold text-white">
                <Palette className="h-5 w-5 text-indigo-400" />
                <span>Create Brand Kit</span>
              </h2>
              <button type="button" onClick={() => setShowBrandModal(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>
            <form onSubmit={handleCreateBrandKit} className="space-y-4">
              <input
                type="text"
                required
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Brand name (e.g. NITRO)"
                className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
              />
              <div className="grid grid-cols-2 gap-3 text-xs text-zinc-300">
                <label className="flex items-center gap-2">
                  <span>Primary</span>
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span>Accent</span>
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                  />
                </label>
              </div>
              <label className="block text-xs text-zinc-400">
                Logo PNG/JPG (Optional)
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setBrandLogo(e.target.files?.[0] || null)}
                  className="mt-1 w-full text-xs text-zinc-300"
                />
              </label>
              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-500 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400"
              >
                Save Brand Kit
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
