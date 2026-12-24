import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { users, workspaces } from "@/db/schema";
import { requireAdminAuthContext } from "@/lib/auth";
import { adminAdjustWorkspaceCredits } from "@/lib/credits";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ workspaceId: string }> }
) {
  try {
    await ensureDatabaseInitialized();
    const admin = await requireAdminAuthContext();
    if (!admin) {
      return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    }

    const { workspaceId } = await context.params;
    const [ws] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);

    if (!ws) {
      return NextResponse.json({ error: "Client workspace not found." }, { status: 404 });
    }

    const body = (await req.json()) as {
      creditDelta?: number;
      reason?: string;
      plan?: string;
      monthlyQuota?: number;
      role?: "user" | "admin";
    };

    let updatedBalance = ws.creditBalance;
    if (typeof body.creditDelta === "number" && body.creditDelta !== 0) {
      updatedBalance = await adminAdjustWorkspaceCredits({
        workspaceId: ws.id,
        adminUserId: admin.user.id,
        delta: body.creditDelta,
        description:
          body.reason?.trim() ||
          `Admin token adjustment (${body.creditDelta > 0 ? "+" : ""}${body.creditDelta.toLocaleString()})`,
      });
    }

    const workspaceUpdates: Partial<typeof workspaces.$inferInsert> = {};
    if (body.plan && body.plan.trim()) {
      workspaceUpdates.plan = body.plan.trim().toLowerCase();
    }
    if (typeof body.monthlyQuota === "number" && body.monthlyQuota > 0) {
      workspaceUpdates.monthlyQuota = Math.round(body.monthlyQuota);
    }

    if (Object.keys(workspaceUpdates).length > 0) {
      await db
        .update(workspaces)
        .set(workspaceUpdates)
        .where(eq(workspaces.id, ws.id));
    }

    if (body.role === "user" || body.role === "admin") {
      if (ws.ownerId === admin.user.id && body.role === "user") {
        return NextResponse.json(
          { error: "You cannot demote your own active admin session." },
          { status: 400 }
        );
      }
      await db.update(users).set({ role: body.role }).where(eq(users.id, ws.ownerId));
    }

    const [freshWs] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, ws.id))
      .limit(1);

    return NextResponse.json({
      ok: true,
      workspace: freshWs,
      creditBalance: updatedBalance,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update client" },
      { status: 400 }
    );
  }
}
