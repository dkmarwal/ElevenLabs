import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { mediaJobs } from "@/db/schema";
import { getAuthContext } from "@/lib/auth";
import { deleteAudioObject } from "@/lib/storage";

export async function GET(req: Request) {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const url = new URL(req.url);
  const tool = url.searchParams.get("tool")?.trim() || "";
  const conditions = [eq(mediaJobs.workspaceId, auth.workspace.id)];
  if (tool) {
    conditions.push(eq(mediaJobs.tool, tool));
  }

  const rows = await db
    .select()
    .from(mediaJobs)
    .where(and(...conditions))
    .orderBy(desc(mediaJobs.createdAt))
    .limit(50);

  return NextResponse.json({
    jobs: rows.map((j) => ({
      ...j,
      outputUrl: j.outputKey ? `/api/audio/${j.outputKey}` : null,
    })),
  });
}

export async function PATCH(req: Request) {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = (await req.json()) as { id?: string; isFavorite?: boolean };
  if (!body.id) {
    return NextResponse.json({ error: "Missing job id" }, { status: 400 });
  }

  const [updated] = await db
    .update(mediaJobs)
    .set({ isFavorite: Boolean(body.isFavorite) })
    .where(and(eq(mediaJobs.id, body.id), eq(mediaJobs.workspaceId, auth.workspace.id)))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  return NextResponse.json({ job: updated });
}

export async function DELETE(req: Request) {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const url = new URL(req.url);
  const id = url.searchParams.get("id")?.trim() || "";
  if (!id) {
    return NextResponse.json({ error: "Missing id query parameter" }, { status: 400 });
  }

  const [deleted] = await db
    .delete(mediaJobs)
    .where(and(eq(mediaJobs.id, id), eq(mediaJobs.workspaceId, auth.workspace.id)))
    .returning();

  if (!deleted) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  if (deleted.outputKey) {
    await deleteAudioObject(deleted.outputKey);
  }
  return NextResponse.json({ ok: true });
}
