"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Loader2, Radio, Trash2 } from "lucide-react";

interface VoiceItem {
  id: string;
  name: string;
  languageLabel: string;
}

interface WidgetItem {
  id: string;
  title: string;
  voiceId: string;
  text: string;
  audioUrl: string;
  theme: string;
  createdAt: string;
}

export default function AudioNativePage() {
  const [voices, setVoices] = useState<VoiceItem[]>([]);
  const [widgets, setWidgets] = useState<WidgetItem[]>([]);
  const [title, setTitle] = useState("How AI Voice Agents Work");
  const [voiceId, setVoiceId] = useState("aria-en");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [text, setText] = useState(
    "Listen to this article on the go. VoxStudio converts long-form blog posts into clean embedded audio players."
  );
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [vResp, wResp] = await Promise.all([
      fetch("/api/voices"),
      fetch("/api/audio-native", { cache: "no-store" }),
    ]);
    if (vResp.ok) {
      const vd = await vResp.json();
      setVoices(vd.voices || []);
    }
    if (wResp.ok) {
      const wd = await wResp.json();
      setWidgets(wd.widgets || []);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/audio-native", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, voiceId, text, theme }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed to create Audio Native player");
      window.dispatchEvent(new Event("vox-credits-updated"));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create widget");
    } finally {
      setLoading(false);
    }
  };

  const deleteWidget = async (id: string) => {
    const resp = await fetch(`/api/audio-native?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (resp.ok) setWidgets((prev) => prev.filter((w) => w.id !== id));
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Audio Native</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Turn blog posts and documentation into embeddable website audio players.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-2xl border border-white/10 bg-[#111116] p-5"
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Article title"
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
          />
          <select
            value={voiceId}
            onChange={(e) => setVoiceId(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
          >
            {voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.languageLabel})
              </option>
            ))}
          </select>
          <select
            value={theme}
            onChange={(e) => setTheme(e.target.value === "light" ? "light" : "dark")}
            className="rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
          >
            <option value="dark">Dark Player Theme</option>
            <option value="light">Light Player Theme</option>
          </select>
        </div>

        <textarea
          rows={4}
          required
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste article text..."
          className="w-full rounded-xl border border-white/10 bg-[#09090d] p-3.5 text-sm text-white"
        />

        <div className="flex items-center justify-between">
          <span className="text-xs text-zinc-400">{text.trim().length} credits</span>
          <button
            type="submit"
            disabled={loading || !text.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />}
            <span>Generate Embed Player</span>
          </button>
        </div>
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </form>

      <div className="space-y-4">
        {widgets.map((w) => {
          const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
          const embedHtml = `<iframe src="${origin}/embed/${w.id}" width="100%" height="140" style="border:0;border-radius:16px;" loading="lazy"></iframe>`;
          return (
            <div key={w.id} className="space-y-3 rounded-2xl border border-white/10 bg-[#111116] p-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-white">{w.title}</div>
                  <div className="text-xs text-zinc-400">Theme: {w.theme}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(embedHtml);
                      setCopiedId(w.id);
                      setTimeout(() => setCopiedId(null), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    {copiedId === w.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === w.id ? "Copied" : "Copy Embed HTML"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteWidget(w.id)}
                    className="rounded p-1 text-zinc-500 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <audio controls src={w.audioUrl} className="w-full" />
              <pre className="overflow-x-auto rounded-xl bg-[#09090d] p-3 text-[11px] text-indigo-200">
                {embedHtml}
              </pre>
            </div>
          );
        })}
      </div>
    </div>
  );
}
