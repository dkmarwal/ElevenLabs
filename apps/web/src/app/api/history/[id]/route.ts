import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { generations } from "@/db/schema";
import { getAuthContext } from "@/lib/auth";
import { deleteAudioObject } from "@/lib/storage";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  const [deleted] = await db
    .delete(generations)
    .where(and(eq(generations.id, id), eq(generations.workspaceId, auth.workspace.id)))
    .returning();

  if (!deleted) {
    return NextResponse.json({ error: "Generation not found." }, { status: 404 });
  }

  await deleteAudioObject(deleted.audioKey);
  return NextResponse.json({ ok: true });
}
