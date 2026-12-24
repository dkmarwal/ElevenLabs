import crypto from "node:crypto";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { creditTransactions, users, workspaceMembers, workspaces } from "@/db/schema";
import { SIGNUP_BONUS_CREDITS } from "./tts-constants";

const SESSION_COOKIE_NAME = "vox_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

function getAuthSecret(): string {
  return process.env.AUTH_SECRET || "dev_voxstudio_change_me_to_a_32_char_random_secret";
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface SessionPayload {
  userId: string;
  workspaceId: string;
  exp: number;
}

export function signSessionToken(payload: Omit<SessionPayload, "exp">): string {
  const full: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getAuthSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", getAuthSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed.userId || !parsed.workspaceId || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function setSessionCookie(userId: string, workspaceId: string): Promise<void> {
  const token = signSessionToken({ userId, workspaceId });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: process.env.NODE_ENV === "production",
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export function isAdminEmail(email: string): boolean {
  const configured =
    process.env.ADMIN_EMAILS || "demo@voxstudio.local,admin@voxstudio.local";
  const allowlist = configured
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return allowlist.includes(email.trim().toLowerCase());
}

export async function createUserWithWorkspace(input: {
  email: string;
  name: string;
  password: string;
  role?: "user" | "admin";
  plan?: string;
  startingCredits?: number;
}) {
  await ensureDatabaseInitialized();
  const normalizedEmail = input.email.trim().toLowerCase();
  const passwordHash = hashPassword(input.password);
  const role = input.role ?? (isAdminEmail(normalizedEmail) ? "admin" : "user");
  const plan = input.plan || "starter";
  const startingCredits = Math.max(0, Math.round(input.startingCredits ?? SIGNUP_BONUS_CREDITS));

  const [user] = await db
    .insert(users)
    .values({
      email: normalizedEmail,
      name: input.name.trim(),
      passwordHash,
      role,
    })
    .returning();

  const slugBase = normalizedEmail.split("@")[0].replace(/[^a-z0-9]/g, "") || "workspace";
  const slug = `${slugBase}-${crypto.randomBytes(3).toString("hex")}`;

  const [workspace] = await db
    .insert(workspaces)
    .values({
      name: `${input.name.trim()}'s Workspace`,
      slug,
      ownerId: user.id,
      plan,
      creditBalance: startingCredits,
      monthlyQuota: Math.max(SIGNUP_BONUS_CREDITS, startingCredits),
    })
    .returning();

  await db.insert(workspaceMembers).values({
    workspaceId: workspace.id,
    userId: user.id,
    role: "owner",
  });

  if (startingCredits > 0) {
    await db.insert(creditTransactions).values({
      workspaceId: workspace.id,
      userId: user.id,
      type: "signup_bonus",
      amount: startingCredits,
      balanceAfter: startingCredits,
      description: `Initial credits for ${plan} workspace`,
      metadata: { plan },
    });
  }

  return { user, workspace };
}

export interface AuthContext {
  user: {
    id: string;
    email: string;
    name: string;
    role: "user" | "admin";
  };
  workspace: {
    id: string;
    name: string;
    slug: string;
    plan: string;
    creditBalance: number;
    monthlyQuota: number;
  };
}

export async function getAuthContext(): Promise<AuthContext | null> {
  await ensureDatabaseInitialized();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = verifySessionToken(token);
  if (!payload) return null;

  const [user] = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
  if (!user) return null;

  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, payload.workspaceId))
    .limit(1);
  if (!workspace) return null;

  const effectiveRole: "user" | "admin" =
    user.role === "admin" || isAdminEmail(user.email) ? "admin" : "user";

  return {
    user: { id: user.id, email: user.email, name: user.name, role: effectiveRole },
    workspace: {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      plan: workspace.plan,
      creditBalance: workspace.creditBalance,
      monthlyQuota: workspace.monthlyQuota,
    },
  };
}

export async function requireAdminAuthContext(): Promise<AuthContext | null> {
  const ctx = await getAuthContext();
  if (!ctx || ctx.user.role !== "admin") return null;
  return ctx;
}

export async function getOrCreateDemoAccount(): Promise<AuthContext> {
  await ensureDatabaseInitialized();
  const demoEmail = "demo@voxstudio.local";
  const [existing] = await db.select().from(users).where(eq(users.email, demoEmail)).limit(1);

  if (existing) {
    if (existing.role !== "admin") {
      await db.update(users).set({ role: "admin" }).where(eq(users.id, existing.id));
    }
    const [ws] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.ownerId, existing.id))
      .limit(1);
    if (ws) {
      return {
        user: { id: existing.id, email: existing.email, name: existing.name, role: "admin" },
        workspace: {
          id: ws.id,
          name: ws.name,
          slug: ws.slug,
          plan: ws.plan,
          creditBalance: ws.creditBalance,
          monthlyQuota: ws.monthlyQuota,
        },
      };
    }
  }

  const { user, workspace } = await createUserWithWorkspace({
    email: demoEmail,
    name: "Demo Creator",
    password: "demo-password-local",
    role: "admin",
  });

  return {
    user: { id: user.id, email: user.email, name: user.name, role: "admin" },
    workspace: {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      plan: workspace.plan,
      creditBalance: workspace.creditBalance,
      monthlyQuota: workspace.monthlyQuota,
    },
  };
}
