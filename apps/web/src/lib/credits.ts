import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys, creditTransactions, workspaces } from "@/db/schema";

export class InsufficientCreditsError extends Error {
  constructor(
    public readonly required: number,
    public readonly available: number
  ) {
    super(`Insufficient credits: requires ${required}, available ${available}`);
    this.name = "InsufficientCreditsError";
  }
}

export async function debitWorkspaceCredits(input: {
  workspaceId: string;
  userId?: string | null;
  apiKeyId?: string | null;
  generationId?: string | null;
  amount: number;
  type: "tts_debit" | "api_tts_debit";
  description: string;
  metadata?: Record<string, unknown>;
}): Promise<number> {
  const amount = Math.max(1, Math.round(input.amount));

  const updated = await db
    .update(workspaces)
    .set({
      creditBalance: sql`${workspaces.creditBalance} - ${amount}`,
    })
    .where(and(eq(workspaces.id, input.workspaceId), gte(workspaces.creditBalance, amount)))
    .returning({ creditBalance: workspaces.creditBalance });

  if (updated.length === 0) {
    const [ws] = await db
      .select({ creditBalance: workspaces.creditBalance })
      .from(workspaces)
      .where(eq(workspaces.id, input.workspaceId))
      .limit(1);
    throw new InsufficientCreditsError(amount, ws?.creditBalance ?? 0);
  }

  const newBalance = updated[0].creditBalance;

  await db.insert(creditTransactions).values({
    workspaceId: input.workspaceId,
    userId: input.userId ?? null,
    apiKeyId: input.apiKeyId ?? null,
    generationId: input.generationId ?? null,
    type: input.type,
    amount: -amount,
    balanceAfter: newBalance,
    description: input.description,
    metadata: input.metadata ?? {},
  });

  if (input.apiKeyId) {
    await db
      .update(apiKeys)
      .set({
        creditsUsed: sql`${apiKeys.creditsUsed} + ${amount}`,
        lastUsedAt: new Date(),
      })
      .where(eq(apiKeys.id, input.apiKeyId));
  }

  return newBalance;
}

export async function creditWorkspace(input: {
  workspaceId: string;
  userId?: string | null;
  generationId?: string | null;
  amount: number;
  type: "topup" | "refund" | "admin_grant";
  description: string;
  plan?: string;
  monthlyQuota?: number;
  metadata?: Record<string, unknown>;
}): Promise<number> {
  const amount = Math.max(1, Math.round(input.amount));

  const [updated] = await db
    .update(workspaces)
    .set({
      creditBalance: sql`${workspaces.creditBalance} + ${amount}`,
      ...(input.plan ? { plan: input.plan } : {}),
      ...(input.monthlyQuota ? { monthlyQuota: input.monthlyQuota } : {}),
    })
    .where(eq(workspaces.id, input.workspaceId))
    .returning({ creditBalance: workspaces.creditBalance });

  if (!updated) {
    throw new Error("Workspace not found for credit adjustment");
  }

  await db.insert(creditTransactions).values({
    workspaceId: input.workspaceId,
    userId: input.userId ?? null,
    generationId: input.generationId ?? null,
    type: input.type,
    amount,
    balanceAfter: updated.creditBalance,
    description: input.description,
    metadata: input.metadata ?? {},
  });

  return updated.creditBalance;
}

export async function adminAdjustWorkspaceCredits(input: {
  workspaceId: string;
  adminUserId: string;
  delta: number;
  description: string;
}): Promise<number> {
  const delta = Math.round(input.delta);
  if (delta === 0) {
    throw new Error("Credit adjustment amount cannot be zero.");
  }

  if (delta > 0) {
    return creditWorkspace({
      workspaceId: input.workspaceId,
      userId: input.adminUserId,
      amount: delta,
      type: "admin_grant",
      description: input.description || `Admin credit grant (+${delta.toLocaleString()})`,
      metadata: { adjustedBy: input.adminUserId },
    });
  }

  const deduction = Math.abs(delta);
  const updated = await db
    .update(workspaces)
    .set({
      creditBalance: sql`GREATEST(0, ${workspaces.creditBalance} - ${deduction})`,
    })
    .where(eq(workspaces.id, input.workspaceId))
    .returning({ creditBalance: workspaces.creditBalance });

  if (updated.length === 0) {
    throw new Error("Workspace not found for credit adjustment");
  }

  const balanceAfter = updated[0].creditBalance;
  await db.insert(creditTransactions).values({
    workspaceId: input.workspaceId,
    userId: input.adminUserId,
    type: "admin_debit",
    amount: -deduction,
    balanceAfter,
    description: input.description || `Admin credit deduction (-${deduction.toLocaleString()})`,
    metadata: { adjustedBy: input.adminUserId },
  });

  return balanceAfter;
}
