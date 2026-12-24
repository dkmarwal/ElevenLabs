import { NextResponse } from "next/server";
import { and, desc, eq, ilike, isNull, or } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { voices } from "@/db/schema";
import { getAuthContext } from "@/lib/auth";

export async function GET(req: Request) {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  const url = new URL(req.url);

  const language = url.searchParams.get("language")?.trim() || "";
  const gender = url.searchParams.get("gender")?.trim() || "";
  const accent = url.searchParams.get("accent")?.trim() || "";
  const useCase = url.searchParams.get("useCase")?.trim() || "";
  const search = url.searchParams.get("search")?.trim() || "";
  const scope = url.searchParams.get("scope")?.trim() || "all";

  const conditions = [
    auth
      ? or(isNull(voices.workspaceId), eq(voices.workspaceId, auth.workspace.id))
      : isNull(voices.workspaceId),
  ];

  if (language) {
    conditions.push(eq(voices.language, language));
  }
  if (gender) {
    conditions.push(eq(voices.gender, gender));
  }
  if (accent) {
    conditions.push(eq(voices.accent, accent));
  }
  if (useCase) {
    conditions.push(eq(voices.useCase, useCase));
  }
  if (scope === "custom") {
    conditions.push(eq(voices.isCustom, true));
  } else if (scope === "catalog") {
    conditions.push(eq(voices.isCustom, false));
  }
  if (search) {
    conditions.push(
      or(ilike(voices.name, `%${search}%`), ilike(voices.description, `%${search}%`))
    );
  }

  const rows = await db
    .select()
    .from(voices)
    .where(and(...conditions))
    .orderBy(desc(voices.isCustom), voices.name);

  return NextResponse.json({
    voices: rows.map((v) => ({
      ...v,
      sampleAudioUrl: v.sampleAudioKey ? `/api/audio/${v.sampleAudioKey}` : null,
    })),
  });
}
