import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { generations } from "@/db/schema";
import { getAuthContext } from "@/lib/auth";

export async function GET() {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rows = await db
    .select()
    .from(generations)
    .where(eq(generations.workspaceId, auth.workspace.id))
    .orderBy(desc(generations.createdAt))
    .limit(50);

  return NextResponse.json({
    generations: rows.map((g) => ({
      ...g,
      audioUrl: `/api/audio/${g.audioKey}`,
    })),
  });
}
