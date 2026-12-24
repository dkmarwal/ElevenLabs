"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Loader2, Sparkles } from "lucide-react";
import type { BillingPlan } from "@/lib/tts-constants";

interface CreditTx {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}

interface BillingData {
  workspace: {
    plan: string;
    creditBalance: number;
    monthlyQuota: number;
  };
  plans: BillingPlan[];
  transactions: CreditTx[];
  gatewaysConfigured: {
    stripe: boolean;
    razorpay: boolean;
  };
}

export default function BillingPage() {
  const [data, setData] = useState<BillingData | null>(null);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<{
    orderId: string;
    provider: "stripe" | "razorpay";
    planName: string;
  } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    const resp = await fetch("/api/billing", { cache: "no-store" });
    if (resp.ok) {
      setData(await resp.json());
    }
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const startCheckout = async (plan: BillingPlan, provider: "stripe" | "razorpay") => {
    setBusyPlan(`${plan.id}:${provider}`);
    setMessage(null);
    try {
      const resp = await fetch("/api/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "checkout", planId: plan.id, provider }),
      });
      const res = await resp.json();
      if (!resp.ok) throw new Error(res.error || "Checkout failed");

      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
        return;
      }

      setPendingOrder({ orderId: res.orderId, provider, planName: plan.name });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not start checkout");
    } finally {
      setBusyPlan(null);
    }
  };

  const simulateWebhook = async () => {
    if (!pendingOrder) return;
    setBusyPlan("webhook");
    try {
      const resp = await fetch("/api/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "simulate_webhook",
          orderId: pendingOrder.orderId,
        }),
      });
      const res = await resp.json();
      if (!resp.ok) throw new Error(res.error || "Webhook simulation failed");

      setMessage(`Fulfilled ${pendingOrder.planName} via ${pendingOrder.provider.toUpperCase()} webhook!`);
      setPendingOrder(null);
      await loadBilling();
      window.dispatchEvent(new Event("vox-credits-updated"));
    } finally {
      setBusyPlan(null);
    }
  };

  if (!data) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#111116] p-8 text-center text-sm text-zinc-400">
        Loading billing & credit ledger...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Billing & Credit Ledger</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Track character usage and top up credits via Stripe (USD) or Razorpay (INR).
          </p>
        </div>

        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 px-5 py-3 text-right">
          <div className="text-xs text-indigo-300">Available Balance</div>
          <div className="text-2xl font-bold tabular-nums text-white">
            {data.workspace.creditBalance.toLocaleString()}
          </div>
        </div>
      </div>

      {pendingOrder && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <div>
            <div className="font-semibold text-amber-200">
              Sandbox {pendingOrder.provider.toUpperCase()} Checkout Created ({pendingOrder.orderId})
            </div>
            <div className="text-xs text-amber-200/80">
              Live gateway keys are not set in `.env.local`. Trigger the webhook handler locally to
              verify credit fulfillment.
            </div>
          </div>
          <button
            type="button"
            onClick={simulateWebhook}
            disabled={busyPlan === "webhook"}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-300"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Simulate Paid Webhook</span>
          </button>
        </div>
      )}

      {message && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          <CheckCircle2 className="h-4 w-4" />
          <span>{message}</span>
        </div>
      )}

      {/* Plans */}
      <div className="grid gap-4 md:grid-cols-3">
        {data.plans.map((plan) => (
          <div
            key={plan.id}
            className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#111116] p-5"
          >
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-white">{plan.name}</h3>
                <span className="text-xs font-medium text-indigo-300">
                  +{plan.credits.toLocaleString()} credits
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-white">
                ${(plan.priceUsdCents / 100).toFixed(0)}{" "}
                <span className="text-xs font-normal text-zinc-400">
                  / ₹{(plan.priceInrPaise / 100).toLocaleString("en-IN")}
                </span>
              </div>
              <p className="mt-2 text-xs text-zinc-400">{plan.description}</p>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => startCheckout(plan, "stripe")}
                disabled={busyPlan !== null}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
              >
                {busyPlan === `${plan.id}:stripe` ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CreditCard className="h-3.5 w-3.5" />
                )}
                <span>Stripe</span>
              </button>
              <button
                type="button"
                onClick={() => startCheckout(plan, "razorpay")}
                disabled={busyPlan !== null}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-100 hover:bg-white/10 disabled:opacity-50"
              >
                {busyPlan === `${plan.id}:razorpay` ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CreditCard className="h-3.5 w-3.5" />
                )}
                <span>Razorpay</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Ledger */}
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#111116]">
        <div className="border-b border-white/10 px-5 py-3.5 text-sm font-semibold text-white">
          Credit Ledger Transactions
        </div>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-white/10 bg-[#0d0d12] text-xs uppercase text-zinc-400">
            <tr>
              <th className="px-5 py-3">Description</th>
              <th className="px-5 py-3">Type</th>
              <th className="px-5 py-3">Change</th>
              <th className="px-5 py-3">Balance After</th>
              <th className="px-5 py-3">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {data.transactions.map((tx) => (
              <tr key={tx.id}>
                <td className="px-5 py-3 text-zinc-200">{tx.description}</td>
                <td className="px-5 py-3">
                  <span className="rounded bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300">
                    {tx.type}
                  </span>
                </td>
                <td
                  className={`px-5 py-3 font-mono text-xs font-semibold ${
                    tx.amount >= 0 ? "text-emerald-400" : "text-rose-300"
                  }`}
                >
                  {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                </td>
                <td className="px-5 py-3 tabular-nums text-zinc-300">
                  {tx.balanceAfter.toLocaleString()}
                </td>
                <td className="px-5 py-3 text-xs text-zinc-500">
                  {new Date(tx.createdAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
