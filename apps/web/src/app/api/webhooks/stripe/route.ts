import { NextResponse } from "next/server";
import { ensureDatabaseInitialized } from "@/db";
import { fulfillBillingOrder, verifyStripeWebhookSignature } from "@/lib/billing";

export async function POST(req: Request) {
  try {
    await ensureDatabaseInitialized();
    const rawBody = await req.text();
    const secret = process.env.STRIPE_WEBHOOK_SECRET;

    if (secret) {
      const sig = req.headers.get("stripe-signature") || "";
      if (!verifyStripeWebhookSignature(rawBody, sig, secret)) {
        return NextResponse.json({ error: "Invalid Stripe signature" }, { status: 400 });
      }
    }

    const event = JSON.parse(rawBody) as {
      type?: string;
      data?: { object?: { id?: string } };
    };

    if (event.type === "checkout.session.completed" && event.data?.object?.id) {
      const result = await fulfillBillingOrder(event.data.object.id);
      return NextResponse.json({ received: true, ...result });
    }

    return NextResponse.json({ received: true, ignored: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Stripe webhook error" },
      { status: 400 }
    );
  }
}
