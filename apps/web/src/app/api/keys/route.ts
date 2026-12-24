import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { apiKeys } from "@/db/schema";
import { generateApiKeyToken } from "@/lib/api-keys";
import { getAuthContext } from "@/lib/auth";

export async function GET() {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rows = await db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      creditsUsed: apiKeys.creditsUsed,
      lastUsedAt: apiKeys.lastUsedAt,
      revokedAt: apiKeys.revokedAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.workspaceId, auth.workspace.id))
    .orderBy(desc(apiKeys.createdAt));

  return NextResponse.json({ keys: rows });
}

export async function POST(req: Request) {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = (await req.json()) as { name?: string };
  const name = body.name?.trim() || "Default API Key";
  const { rawKey, keyPrefix, keyHash } = generateApiKeyToken();

  const [created] = await db
    .insert(apiKeys)
    .values({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      name,
      keyPrefix,
      keyHash,
    })
    .returning({
      id: apiKeys.id,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      creditsUsed: apiKeys.creditsUsed,
      createdAt: apiKeys.createdAt,
    });

  return NextResponse.json({ key: created, rawKey }, { status: 201 });
}
