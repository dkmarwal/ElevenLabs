import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { audiobooks } from "@/db/schema";
import { callWorkerJson } from "@/lib/ai-worker";
import { getAuthContext } from "@/lib/auth";
import { getAudioObject, putAudioObject } from "@/lib/storage";
import { runMeteredTtsGeneration } from "@/lib/tts-service";

export async function GET() {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rows = await db
    .select()
    .from(audiobooks)
    .where(eq(audiobooks.workspaceId, auth.workspace.id))
    .orderBy(desc(audiobooks.createdAt));

  return NextResponse.json({
    books: rows.map((b) => ({
      ...b,
      compiledAudioUrl: b.compiledAudioKey ? `/api/audio/${b.compiledAudioKey}` : null,
      chapters: (b.chapters || []).map((ch) => ({
        ...ch,
        audioUrl: ch.audioKey ? `/api/audio/${ch.audioKey}` : null,
      })),
    })),
  });
}

export async function POST(req: Request) {
  try {
    await ensureDatabaseInitialized();
    const auth = await getAuthContext();
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const body = (await req.json()) as {
      action?: "create" | "save_chapters" | "render_chapter" | "compile_book";
      bookId?: string;
      title?: string;
      author?: string;
      defaultVoiceId?: string;
      chapterId?: string;
      chapters?: Array<{ id: string; title: string; voiceId: string; text: string }>;
    };

    if (body.action === "create") {
      const title = body.title?.trim() || "Untitled Audiobook";
      const author = body.author?.trim() || auth.user.name;
      const defaultVoiceId = body.defaultVoiceId || "ryan-uk";
      const initialChapters = body.chapters?.length
        ? body.chapters
        : [
            {
              id: crypto.randomUUID(),
              title: "Chapter 1: Introduction",
              voiceId: defaultVoiceId,
              text: "Welcome to Chapter One. Edit this narration or add more chapters below.",
            },
          ];

      const [book] = await db
        .insert(audiobooks)
        .values({
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          title,
          author,
          defaultVoiceId,
          chapters: initialChapters,
        })
        .returning();

      return NextResponse.json({ book }, { status: 201 });
    }

    if (!body.bookId) {
      return NextResponse.json({ error: "bookId is required." }, { status: 400 });
    }

    const [book] = await db
      .select()
      .from(audiobooks)
      .where(and(eq(audiobooks.id, body.bookId), eq(audiobooks.workspaceId, auth.workspace.id)))
      .limit(1);

    if (!book) {
      return NextResponse.json({ error: "Audiobook project not found." }, { status: 404 });
    }

    if (body.action === "save_chapters" && Array.isArray(body.chapters)) {
      const existingMap = new Map((book.chapters || []).map((c) => [c.id, c]));
      const merged = body.chapters.map((c) => ({
        ...c,
        audioKey: existingMap.get(c.id)?.audioKey ?? null,
        durationMs: existingMap.get(c.id)?.durationMs ?? 0,
      }));
      const [updated] = await db
        .update(audiobooks)
        .set({ chapters: merged })
        .where(eq(audiobooks.id, book.id))
        .returning();
      return NextResponse.json({ book: updated });
    }

    if (body.action === "render_chapter" && body.chapterId) {
      const chapters = [...(book.chapters || [])];
      const idx = chapters.findIndex((c) => c.id === body.chapterId);
      if (idx === -1) {
        return NextResponse.json({ error: "Chapter not found." }, { status: 404 });
      }
      const ch = chapters[idx];
      const res = await runMeteredTtsGeneration({
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        voiceId: ch.voiceId || book.defaultVoiceId,
        text: ch.text,
        format: "mp3",
      });
      chapters[idx] = {
        ...ch,
        audioKey: res.generation.audioKey,
        durationMs: res.generation.durationMs,
      };
      const [updated] = await db
        .update(audiobooks)
        .set({ chapters })
        .where(eq(audiobooks.id, book.id))
        .returning();
      return NextResponse.json({
        book: {
          ...updated,
          chapters: updated.chapters.map((c) => ({
            ...c,
            audioUrl: c.audioKey ? `/api/audio/${c.audioKey}` : null,
          })),
        },
        creditBalance: res.balanceAfter,
      });
    }

    if (body.action === "compile_book") {
      const clips: Array<{ audio_base64: string; ext: string }> = [];
      for (const ch of book.chapters || []) {
        if (!ch.audioKey) continue;
        const buf = await getAudioObject(ch.audioKey);
        if (buf) clips.push({ audio_base64: buf.toString("base64"), ext: "mp3" });
      }
      if (clips.length === 0) {
        return NextResponse.json(
          { error: "Render at least one chapter before compiling the audiobook." },
          { status: 400 }
        );
      }

      const merged = await callWorkerJson<{ audio_base64: string; duration_ms: number }>(
        "/tools/concat",
        { clips, output_format: "mp3", gap_sec: 0.75 },
        240000
      );
      const compiledKey = `audiobooks/${auth.workspace.id}/${book.id}.mp3`;
      await putAudioObject(compiledKey, Buffer.from(merged.audio_base64, "base64"), "audio/mpeg");

      const [updated] = await db
        .update(audiobooks)
        .set({ compiledAudioKey: compiledKey })
        .where(eq(audiobooks.id, book.id))
        .returning();

      return NextResponse.json({
        book: {
          ...updated,
          compiledAudioUrl: `/api/audio/${compiledKey}`,
          chapters: updated.chapters.map((c) => ({
            ...c,
            audioUrl: c.audioKey ? `/api/audio/${c.audioKey}` : null,
          })),
        },
      });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Audiobook request failed" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const url = new URL(req.url);
  const id = url.searchParams.get("id") || "";
  await db
    .delete(audiobooks)
    .where(and(eq(audiobooks.id, id), eq(audiobooks.workspaceId, auth.workspace.id)));
  return NextResponse.json({ ok: true });
}
