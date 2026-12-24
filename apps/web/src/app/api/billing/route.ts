import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { billingOrders, creditTransactions } from "@/db/schema";
import { getAuthContext } from "@/lib/auth";
import { createCheckoutOrder, fulfillBillingOrder } from "@/lib/billing";
import { BILLING_PLANS } from "@/lib/tts-constants";

export async function GET() {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const [transactions, orders] = await Promise.all([
    db
      .select()
      .from(creditTransactions)
      .where(eq(creditTransactions.workspaceId, auth.workspace.id))
      .orderBy(desc(creditTransactions.createdAt))
      .limit(30),
    db
      .select()
      .from(billingOrders)
      .where(eq(billingOrders.workspaceId, auth.workspace.id))
      .orderBy(desc(billingOrders.createdAt))
      .limit(20),
  ]);

  return NextResponse.json({
    workspace: auth.workspace,
    plans: BILLING_PLANS,
    transactions,
    orders,
    gatewaysConfigured: {
      stripe: Boolean(process.env.STRIPE_SECRET_KEY),
      razorpay: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    },
  });
}

export async function POST(req: Request) {
  try {
    await ensureDatabaseInitialized();
    const auth = await getAuthContext();
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const body = (await req.json()) as {
      action?: "checkout" | "simulate_webhook";
      provider?: "stripe" | "razorpay";
      planId?: string;
      orderId?: string;
    };

    if (body.action === "simulate_webhook" && body.orderId) {
      const fulfilled = await fulfillBillingOrder(body.orderId);
      return NextResponse.json(fulfilled);
    }

    const provider = body.provider === "razorpay" ? "razorpay" : "stripe";
    const planId = body.planId || "creator";

    const checkout = await createCheckoutOrder({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      provider,
      planId,
    });

    return NextResponse.json(checkout, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Billing request failed" },
      { status: 400 }
    );
  }
}
