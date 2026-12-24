import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { billingOrders } from "@/db/schema";
import { creditWorkspace } from "./credits";
import { BILLING_PLANS, type BillingPlan } from "./tts-constants";

export function getBillingPlan(planId: string): BillingPlan | undefined {
  return BILLING_PLANS.find((p) => p.id === planId);
}

export async function createCheckoutOrder(input: {
  workspaceId: string;
  userId: string;
  provider: "stripe" | "razorpay";
  planId: string;
}) {
  const plan = getBillingPlan(input.planId);
  if (!plan) {
    throw new Error(`Unknown billing plan: ${input.planId}`);
  }

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");

  if (input.provider === "stripe") {
    const stripeSecret = process.env.STRIPE_SECRET_KEY;
    if (stripeSecret) {
      const form = new URLSearchParams({
        mode: "payment",
        success_url: `${appUrl}/studio/billing?checkout=success&provider=stripe`,
        cancel_url: `${appUrl}/studio/billing?checkout=cancelled`,
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][product_data][name]": `VoxStudio ${plan.name} (${plan.credits.toLocaleString()} credits)`,
        "line_items[0][price_data][unit_amount]": String(plan.priceUsdCents),
        "line_items[0][quantity]": "1",
        "metadata[workspaceId]": input.workspaceId,
        "metadata[planId]": plan.id,
      });

      const resp = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${stripeSecret}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
      });
      if (!resp.ok) {
        throw new Error(`Stripe checkout creation failed: ${await resp.text()}`);
      }
      const session = (await resp.json()) as { id: string; url: string };
      await db.insert(billingOrders).values({
        workspaceId: input.workspaceId,
        userId: input.userId,
        provider: "stripe",
        externalOrderId: session.id,
        planId: plan.id,
        creditsGranted: plan.credits,
        amountCents: plan.priceUsdCents,
        currency: "USD",
        status: "pending",
      });
      return { mode: "live" as const, orderId: session.id, checkoutUrl: session.url, plan };
    }

    const simulatedId = `cs_test_${crypto.randomBytes(10).toString("hex")}`;
    await db.insert(billingOrders).values({
      workspaceId: input.workspaceId,
      userId: input.userId,
      provider: "stripe",
      externalOrderId: simulatedId,
      planId: plan.id,
      creditsGranted: plan.credits,
      amountCents: plan.priceUsdCents,
      currency: "USD",
      status: "pending",
    });
    return { mode: "sandbox" as const, orderId: simulatedId, checkoutUrl: null, plan };
  }

  // Razorpay order creation
  const rzpKey = process.env.RAZORPAY_KEY_ID;
  const rzpSecret = process.env.RAZORPAY_KEY_SECRET;
  if (rzpKey && rzpSecret) {
    const auth = Buffer.from(`${rzpKey}:${rzpSecret}`).toString("base64");
    const resp = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: plan.priceInrPaise,
        currency: "INR",
        receipt: `vox_${Date.now()}`,
        notes: {
          workspaceId: input.workspaceId,
          planId: plan.id,
        },
      }),
    });
    if (!resp.ok) {
      throw new Error(`Razorpay order creation failed: ${await resp.text()}`);
    }
    const order = (await resp.json()) as { id: string };
    await db.insert(billingOrders).values({
      workspaceId: input.workspaceId,
      userId: input.userId,
      provider: "razorpay",
      externalOrderId: order.id,
      planId: plan.id,
      creditsGranted: plan.credits,
      amountCents: plan.priceInrPaise,
      currency: "INR",
      status: "pending",
    });
    return { mode: "live" as const, orderId: order.id, checkoutUrl: null, plan };
  }

  const simulatedId = `order_test_${crypto.randomBytes(10).toString("hex")}`;
  await db.insert(billingOrders).values({
    workspaceId: input.workspaceId,
    userId: input.userId,
    provider: "razorpay",
    externalOrderId: simulatedId,
    planId: plan.id,
    creditsGranted: plan.credits,
    amountCents: plan.priceInrPaise,
    currency: "INR",
    status: "pending",
  });
  return { mode: "sandbox" as const, orderId: simulatedId, checkoutUrl: null, plan };
}

export async function fulfillBillingOrder(externalOrderId: string) {
  const [order] = await db
    .select()
    .from(billingOrders)
    .where(eq(billingOrders.externalOrderId, externalOrderId))
    .limit(1);

  if (!order) {
    throw new Error(`Billing order not found: ${externalOrderId}`);
  }
  if (order.status === "paid") {
    return { alreadyPaid: true, order };
  }

  const [marked] = await db
    .update(billingOrders)
    .set({ status: "paid", paidAt: new Date() })
    .where(eq(billingOrders.id, order.id))
    .returning();

  const plan = getBillingPlan(order.planId);
  const newBalance = await creditWorkspace({
    workspaceId: order.workspaceId,
    userId: order.userId,
    amount: order.creditsGranted,
    type: "topup",
    plan: order.planId,
    monthlyQuota: plan?.credits ?? order.creditsGranted,
    description: `${order.provider.toUpperCase()} ${plan?.name ?? order.planId} plan credit top-up`,
    metadata: {
      provider: order.provider,
      externalOrderId: order.externalOrderId,
    },
  });

  return { alreadyPaid: false, order: marked, newBalance };
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string
): boolean {
  const parts = Object.fromEntries(
    signatureHeader.split(",").map((part) => {
      const [k, v] = part.split("=");
      return [k?.trim(), v?.trim()];
    })
  );
  const timestamp = parts.t;
  const v1 = parts.v1;
  if (!timestamp || !v1) return false;
  const signedPayload = `${timestamp}.${rawBody}`;
  const expected = crypto.createHmac("sha256", secret).update(signedPayload).digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");
  const actualBuf = Buffer.from(v1, "hex");
  return expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string
): boolean {
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");
  const actualBuf = Buffer.from(signatureHeader, "hex");
  return expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
}
