import { NextResponse } from "next/server";
import { ensureDatabaseInitialized } from "@/db";
import { fulfillBillingOrder, verifyRazorpayWebhookSignature } from "@/lib/billing";

export async function POST(req: Request) {
  try {
    await ensureDatabaseInitialized();
    const rawBody = await req.text();
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (secret) {
      const sig = req.headers.get("x-razorpay-signature") || "";
      if (!verifyRazorpayWebhookSignature(rawBody, sig, secret)) {
        return NextResponse.json({ error: "Invalid Razorpay signature" }, { status: 400 });
      }
    }

    const event = JSON.parse(rawBody) as {
      event?: string;
      payload?: {
        payment?: { entity?: { order_id?: string } };
        order?: { entity?: { id?: string } };
      };
    };

    const orderId =
      event.payload?.payment?.entity?.order_id || event.payload?.order?.entity?.id;

    if ((event.event === "payment.captured" || event.event === "order.paid") && orderId) {
      const result = await fulfillBillingOrder(orderId);
      return NextResponse.json({ received: true, ...result });
    }

    return NextResponse.json({ received: true, ignored: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Razorpay webhook error" },
      { status: 400 }
    );
  }
}
