import crypto from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { apiKeys, workspaces } from "@/db/schema";

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function generateApiKeyToken(): { rawKey: string; keyPrefix: string; keyHash: string } {
  const secretPart = crypto.randomBytes(24).toString("hex");
  const rawKey = `vx_live_${secretPart}`;
  const keyPrefix = `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;
  const keyHash = hashApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export async function authenticateApiKeyFromHeaders(headers: Headers) {
  await ensureDatabaseInitialized();
  const xiKey = headers.get("xi-api-key")?.trim();
  const authHeader = headers.get("authorization")?.trim();
  const bearer = authHeader?.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : undefined;

  const rawKey = xiKey || bearer;
  if (!rawKey) return null;

  const keyHash = hashApiKey(rawKey);
  const [record] = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.keyHash, keyHash), isNull(apiKeys.revokedAt)))
    .limit(1);

  if (!record) return null;

  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, record.workspaceId))
    .limit(1);

  if (!workspace) return null;

  return {
    apiKey: record,
    workspace,
  };
}
