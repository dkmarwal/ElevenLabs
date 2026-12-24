import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { apiKeys } from "@/db/schema";
import { getAuthContext } from "@/lib/auth";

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
  const [updated] = await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.workspaceId, auth.workspace.id)))
    .returning({ id: apiKeys.id });

  if (!updated) {
    return NextResponse.json({ error: "API key not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
