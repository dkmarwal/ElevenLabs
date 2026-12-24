"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpen, Download, Loader2, Play, Plus, Save, Trash2 } from "lucide-react";

interface VoiceItem {
  id: string;
  name: string;
  languageLabel: string;
  isCustom: boolean;
}

interface ChapterItem {
  id: string;
  title: string;
  voiceId: string;
  text: string;
  audioUrl?: string | null;
  durationMs?: number;
}

interface BookItem {
  id: string;
  title: string;
  author: string;
  defaultVoiceId: string;
  chapters: ChapterItem[];
  compiledAudioUrl: string | null;
}

export default function AudiobooksPage() {
  const [voices, setVoices] = useState<VoiceItem[]>([]);
  const [books, setBooks] = useState<BookItem[]>([]);
  const [selectedBook, setSelectedBook] = useState<BookItem | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newAuthor, setNewAuthor] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (keepId?: string) => {
    const [vResp, bResp] = await Promise.all([
      fetch("/api/voices"),
      fetch("/api/audiobooks", { cache: "no-store" }),
    ]);
    if (vResp.ok) {
      const vd = await vResp.json();
      setVoices(vd.voices || []);
    }
    if (bResp.ok) {
      const bd = await bResp.json();
      const list: BookItem[] = bd.books || [];
      setBooks(list);
      const target = (keepId && list.find((b) => b.id === keepId)) || list[0] || null;
      setSelectedBook(target);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("create");
    setError(null);
    try {
      const resp = await fetch("/api/audiobooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          title: newTitle.trim() || "New Audiobook",
          author: newAuthor.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not create audiobook");
      setNewTitle("");
      setNewAuthor("");
      await loadAll(data.book.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create book");
    } finally {
      setBusy(null);
    }
  };

  const saveChapters = async () => {
    if (!selectedBook) return;
    setBusy("save");
    setError(null);
    try {
      const resp = await fetch("/api/audiobooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_chapters",
          bookId: selectedBook.id,
          chapters: selectedBook.chapters,
        }),
      });
      if (!resp.ok) throw new Error("Save failed");
      await loadAll(selectedBook.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(null);
    }
  };

  const renderChapter = async (chapterId: string) => {
    if (!selectedBook) return;
    setBusy(chapterId);
    setError(null);
    try {
      // Persist latest edits first
      await fetch("/api/audiobooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_chapters",
          bookId: selectedBook.id,
          chapters: selectedBook.chapters,
        }),
      });

      const resp = await fetch("/api/audiobooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "render_chapter",
          bookId: selectedBook.id,
          chapterId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Chapter render failed");
      window.dispatchEvent(new Event("vox-credits-updated"));
      await loadAll(selectedBook.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chapter render failed");
    } finally {
      setBusy(null);
    }
  };

  const compileFullBook = async () => {
    if (!selectedBook) return;
    setBusy("compile");
    setError(null);
    try {
      const resp = await fetch("/api/audiobooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "compile_book", bookId: selectedBook.id }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Compilation failed");
      await loadAll(selectedBook.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Compilation failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Audiobooks Studio</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Write chapters, assign distinct narrator voices, render each chapter, and compile into a
          full audiobook MP3.
        </p>
      </div>

      {/* Create Book */}
      <form
        onSubmit={handleCreateBook}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#111116] p-4"
      >
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Book title (e.g. Echoes of Tomorrow)"
          className="min-w-[200px] flex-1 rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
        />
        <input
          type="text"
          value={newAuthor}
          onChange={(e) => setNewAuthor(e.target.value)}
          placeholder="Author name"
          className="w-48 rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white"
        />
        <button
          type="submit"
          disabled={busy !== null}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
        >
          <Plus className="h-4 w-4" />
          <span>New Audiobook</span>
        </button>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {books.length > 0 && selectedBook && (
        <div className="grid gap-6 lg:grid-cols-4">
          {/* Book Selector */}
          <div className="space-y-2 rounded-2xl border border-white/10 bg-[#111116] p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Your Projects
            </div>
            {books.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBook(b)}
                className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                  selectedBook.id === b.id
                    ? "border-indigo-500/50 bg-indigo-500/15 text-white"
                    : "border-white/5 bg-white/[0.02] text-zinc-400 hover:text-white"
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-medium">
                  <BookOpen className="h-3.5 w-3.5 text-indigo-400" />
                  <span className="truncate">{b.title}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-500">
                  {b.chapters.length} chapters
                </div>
              </button>
            ))}
          </div>

          {/* Chapters Editor */}
          <div className="space-y-4 lg:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#111116] p-4">
              <div>
                <h2 className="text-base font-bold text-white">{selectedBook.title}</h2>
                <div className="text-xs text-zinc-400">By {selectedBook.author || "Creator"}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedBook({
                      ...selectedBook,
                      chapters: [
                        ...selectedBook.chapters,
                        {
                          id: `ch_${Date.now()}`,
                          title: `Chapter ${selectedBook.chapters.length + 1}`,
                          voiceId: selectedBook.defaultVoiceId || "ryan-uk",
                          text: "",
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Chapter</span>
                </button>
                <button
                  type="button"
                  onClick={saveChapters}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Draft</span>
                </button>
                <button
                  type="button"
                  onClick={compileFullBook}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {busy === "compile" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Compile Full Audiobook</span>
                </button>
              </div>
            </div>

            {selectedBook.compiledAudioUrl && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                <div className="text-xs font-semibold text-emerald-200">
                  Compiled Audiobook Master Ready
                </div>
                <audio controls src={selectedBook.compiledAudioUrl} className="h-9 flex-1" />
                <a
                  href={`${selectedBook.compiledAudioUrl}?download=1`}
                  download={`${selectedBook.title}.mp3`}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </a>
              </div>
            )}

            {selectedBook.chapters.map((ch, idx) => (
              <div
                key={ch.id}
                className="space-y-3 rounded-2xl border border-white/10 bg-[#111116] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={ch.title}
                    onChange={(e) => {
                      const next = [...selectedBook.chapters];
                      next[idx] = { ...ch, title: e.target.value };
                      setSelectedBook({ ...selectedBook, chapters: next });
                    }}
                    className="flex-1 rounded-lg border border-white/10 bg-[#09090d] px-3 py-1.5 text-sm font-medium text-white"
                  />
                  <select
                    value={ch.voiceId}
                    onChange={(e) => {
                      const next = [...selectedBook.chapters];
                      next[idx] = { ...ch, voiceId: e.target.value };
                      setSelectedBook({ ...selectedBook, chapters: next });
                    }}
                    className="rounded-lg border border-white/10 bg-[#09090d] px-2.5 py-1.5 text-xs text-white"
                  >
                    {voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.isCustom ? "[Cloned] " : ""}
                        {v.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => renderChapter(ch.id)}
                    disabled={busy !== null || !ch.text.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                  >
                    {busy === ch.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>Render Chapter</span>
                  </button>
                  {selectedBook.chapters.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedBook({
                          ...selectedBook,
                          chapters: selectedBook.chapters.filter((c) => c.id !== ch.id),
                        })
                      }
                      className="rounded p-1 text-zinc-500 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <textarea
                  rows={4}
                  value={ch.text}
                  onChange={(e) => {
                    const next = [...selectedBook.chapters];
                    next[idx] = { ...ch, text: e.target.value };
                    setSelectedBook({ ...selectedBook, chapters: next });
                  }}
                  placeholder="Write chapter narration here..."
                  className="w-full rounded-xl border border-white/10 bg-[#09090d] p-3 text-sm text-zinc-100"
                />

                {ch.audioUrl && <audio controls src={ch.audioUrl} className="h-9 w-full" />}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
