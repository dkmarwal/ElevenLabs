import { NextResponse } from "next/server";
import { desc, eq, isNull, sql } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import {
  apiKeys,
  creditTransactions,
  generations,
  users,
  voices,
  workspaces,
} from "@/db/schema";
import { createUserWithWorkspace, requireAdminAuthContext } from "@/lib/auth";

export async function GET(req: Request) {
  await ensureDatabaseInitialized();
  const admin = await requireAdminAuthContext();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const url = new URL(req.url);
  const search = (url.searchParams.get("search") || "").trim().toLowerCase();

  const [wsRows, genAggs, voiceAggs, keyAggs, recentTxs] = await Promise.all([
    db
      .select({
        workspaceId: workspaces.id,
        workspaceName: workspaces.name,
        slug: workspaces.slug,
        plan: workspaces.plan,
        creditBalance: workspaces.creditBalance,
        monthlyQuota: workspaces.monthlyQuota,
        createdAt: workspaces.createdAt,
        userId: users.id,
        userName: users.name,
        userEmail: users.email,
        userRole: users.role,
      })
      .from(workspaces)
      .innerJoin(users, eq(workspaces.ownerId, users.id))
      .orderBy(desc(workspaces.createdAt)),
    db
      .select({
        workspaceId: generations.workspaceId,
        count: sql<number>`count(*)::int`,
        creditsUsed: sql<number>`coalesce(sum(${generations.creditsUsed}), 0)::int`,
        durationMs: sql<number>`coalesce(sum(${generations.durationMs}), 0)::int`,
      })
      .from(generations)
      .groupBy(generations.workspaceId),
    db
      .select({
        workspaceId: voices.workspaceId,
        count: sql<number>`count(*)::int`,
      })
      .from(voices)
      .where(eq(voices.isCustom, true))
      .groupBy(voices.workspaceId),
    db
      .select({
        workspaceId: apiKeys.workspaceId,
        count: sql<number>`count(*)::int`,
      })
      .from(apiKeys)
      .where(isNull(apiKeys.revokedAt))
      .groupBy(apiKeys.workspaceId),
    db
      .select({
        id: creditTransactions.id,
        workspaceId: creditTransactions.workspaceId,
        workspaceName: workspaces.name,
        userEmail: users.email,
        type: creditTransactions.type,
        amount: creditTransactions.amount,
        balanceAfter: creditTransactions.balanceAfter,
        description: creditTransactions.description,
        createdAt: creditTransactions.createdAt,
      })
      .from(creditTransactions)
      .innerJoin(workspaces, eq(creditTransactions.workspaceId, workspaces.id))
      .innerJoin(users, eq(workspaces.ownerId, users.id))
      .orderBy(desc(creditTransactions.createdAt))
      .limit(25),
  ]);

  const genMap = new Map(genAggs.map((g) => [g.workspaceId, g]));
  const voiceMap = new Map(voiceAggs.map((v) => [v.workspaceId || "", v.count]));
  const keyMap = new Map(keyAggs.map((k) => [k.workspaceId, k.count]));

  const allClients = wsRows.map((row) => {
    const gen = genMap.get(row.workspaceId);
    return {
      ...row,
      generationsCount: gen?.count ?? 0,
      creditsConsumed: gen?.creditsUsed ?? 0,
      durationMs: gen?.durationMs ?? 0,
      customVoicesCount: voiceMap.get(row.workspaceId) ?? 0,
      activeKeysCount: keyMap.get(row.workspaceId) ?? 0,
    };
  });

  const filteredClients = search
    ? allClients.filter(
        (c) =>
          c.userName.toLowerCase().includes(search) ||
          c.userEmail.toLowerCase().includes(search) ||
          c.workspaceName.toLowerCase().includes(search) ||
          c.plan.toLowerCase().includes(search)
      )
    : allClients;

  const summary = {
    totalClients: allClients.length,
    totalCreditsAvailable: allClients.reduce((acc, c) => acc + c.creditBalance, 0),
    totalCreditsConsumed: allClients.reduce((acc, c) => acc + c.creditsConsumed, 0),
    totalGenerations: allClients.reduce((acc, c) => acc + c.generationsCount, 0),
    totalDurationMs: allClients.reduce((acc, c) => acc + c.durationMs, 0),
    totalCustomVoices: allClients.reduce((acc, c) => acc + c.customVoicesCount, 0),
    totalActiveKeys: allClients.reduce((acc, c) => acc + c.activeKeysCount, 0),
  };

  return NextResponse.json({
    summary,
    clients: filteredClients,
    recentTransactions: recentTxs,
  });
}

export async function POST(req: Request) {
  try {
    await ensureDatabaseInitialized();
    const admin = await requireAdminAuthContext();
    if (!admin) {
      return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    }

    const body = (await req.json()) as {
      name?: string;
      email?: string;
      password?: string;
      plan?: string;
      startingCredits?: number;
      role?: "user" | "admin";
    };

    const name = body.name?.trim() || "";
    const email = body.email?.trim().toLowerCase() || "";
    const password = body.password || "";
    const plan = body.plan || "creator";
    const startingCredits = Number(body.startingCredits ?? 25000);
    const role = body.role === "admin" ? "admin" : "user";

    if (name.length < 2) {
      return NextResponse.json({ error: "Client name must be at least 2 characters." }, { status: 400 });
    }
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ error: "Password must be at least 6 characters." }, { status: 400 });
    }

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing) {
      return NextResponse.json({ error: "A user with this email already exists." }, { status: 409 });
    }

    const created = await createUserWithWorkspace({
      name,
      email,
      password,
      plan,
      startingCredits,
      role,
    });

    return NextResponse.json(
      {
        user: {
          id: created.user.id,
          name: created.user.name,
          email: created.user.email,
          role: created.user.role,
        },
        workspace: created.workspace,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not create client" },
      { status: 400 }
    );
  }
}
