import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { users, workspaces } from "@/db/schema";
import { getOrCreateDemoAccount, setSessionCookie, verifyPassword } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    await ensureDatabaseInitialized();
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      demo?: boolean;
    };

    if (body.demo) {
      const demo = await getOrCreateDemoAccount();
      await setSessionCookie(demo.user.id, demo.workspace.id);
      return NextResponse.json(demo);
    }

    const email = body.email?.trim().toLowerCase() || "";
    const password = body.password || "";
    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const [workspace] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.ownerId, user.id))
      .limit(1);

    if (!workspace) {
      return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    }

    await setSessionCookie(user.id, workspace.id);
    return NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        plan: workspace.plan,
        creditBalance: workspace.creditBalance,
        monthlyQuota: workspace.monthlyQuota,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Login failed" },
      { status: 500 }
    );
  }
}
