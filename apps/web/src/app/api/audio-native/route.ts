import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { audioNativeWidgets } from "@/db/schema";
import { getAuthContext } from "@/lib/auth";
import { runMeteredTtsGeneration } from "@/lib/tts-service";

export async function GET() {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rows = await db
    .select()
    .from(audioNativeWidgets)
    .where(eq(audioNativeWidgets.workspaceId, auth.workspace.id))
    .orderBy(desc(audioNativeWidgets.createdAt));

  return NextResponse.json({
    widgets: rows.map((w) => ({
      ...w,
      audioUrl: `/api/audio/${w.audioKey}`,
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
      title?: string;
      voiceId?: string;
      text?: string;
      theme?: string;
    };

    const title = body.title?.trim() || "Article Audio Player";
    const text = body.text?.trim() || "";
    const voiceId = body.voiceId || "aria-en";
    const theme = body.theme === "light" ? "light" : "dark";

    if (!text) {
      return NextResponse.json({ error: "Article text is required." }, { status: 400 });
    }

    const tts = await runMeteredTtsGeneration({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      voiceId,
      text,
      format: "mp3",
    });

    const [widget] = await db
      .insert(audioNativeWidgets)
      .values({
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        title,
        voiceId,
        text,
        audioKey: tts.generation.audioKey,
        theme,
      })
      .returning();

    return NextResponse.json(
      {
        widget: { ...widget, audioUrl: `/api/audio/${widget.audioKey}` },
        creditBalance: tts.balanceAfter,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not create Audio Native widget" },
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
    .delete(audioNativeWidgets)
    .where(and(eq(audioNativeWidgets.id, id), eq(audioNativeWidgets.workspaceId, auth.workspace.id)));
  return NextResponse.json({ ok: true });
}
