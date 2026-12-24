import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { users } from "@/db/schema";
import { createUserWithWorkspace, setSessionCookie } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    await ensureDatabaseInitialized();
    const body = (await req.json()) as {
      email?: string;
      name?: string;
      password?: string;
    };

    const email = body.email?.trim().toLowerCase() || "";
    const name = body.name?.trim() || "";
    const password = body.password || "";

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
    }
    if (name.length < 2) {
      return NextResponse.json({ error: "Name must be at least 2 characters." }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ error: "Password must be at least 6 characters." }, { status: 400 });
    }

    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    }

    const { user, workspace } = await createUserWithWorkspace({ email, name, password });
    await setSessionCookie(user.id, workspace.id);

    return NextResponse.json(
      {
        user: { id: user.id, email: user.email, name: user.name },
        workspace: {
          id: workspace.id,
          name: workspace.name,
          plan: workspace.plan,
          creditBalance: workspace.creditBalance,
          monthlyQuota: workspace.monthlyQuota,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Registration failed" },
      { status: 500 }
    );
  }
}
