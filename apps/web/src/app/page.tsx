import Link from "next/link";
import {
  ArrowRight,
  AudioWaveform,
  Check,
  Code2,
  Cpu,
  Globe2,
  Mic2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { LandingPlayground } from "@/components/LandingPlayground";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BILLING_PLANS } from "@/lib/tts-constants";

const FEATURES = [
  {
    icon: Cpu,
    title: "Hybrid AI Speech Engine",
    description:
      "Runs neural English & Hindi voices out of the box, with a clean adapter to swap in local GPU models (Kokoro/XTTS) or external APIs anytime.",
  },
  {
    icon: Mic2,
    title: "Instant Voice Cloning",
    description:
      "Upload or record a 10–30 second sample. FFmpeg validates SNR, loudness, and clipping before requiring explicit owner consent.",
  },
  {
    icon: AudioWaveform,
    title: "Broadcast Audio Mastering",
    description:
      "Every generated clip is automatically normalized to -16 LUFS, transcoded to 192 kbps MP3 or 44.1kHz WAV, and stored in MinIO S3.",
  },
  {
    icon: Globe2,
    title: "English & Hindi Native Catalog",
    description:
      "Filterable voice library across US, UK, Indian English, and Hindi speakers with speed, stability, similarity, and emotion controls.",
  },
  {
    icon: Code2,
    title: "Drop-In Developer API",
    description:
      "Generate scoped workspace API keys and stream audio directly from POST /v1/text-to-speech/{voiceId} with per-key credit tracking.",
  },
  {
    icon: ShieldCheck,
    title: "Atomic Credit Metering",
    description:
      "Every workspace tracks character debits, automatic refunds on failures, and Stripe & Razorpay webhook-ready credit top-ups.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#09090b]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 shadow-md shadow-indigo-500/30">
              <AudioWaveform className="h-4 w-4 text-white" />
            </div>
            <span className="text-base font-bold tracking-tight text-white">VoxStudio</span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm text-zinc-400 md:flex">
            <a href="#playground" className="transition hover:text-white">
              Playground
            </a>
            <a href="#features" className="transition hover:text-white">
              Features
            </a>
            <a href="#pricing" className="transition hover:text-white">
              Pricing
            </a>
            <Link href="/studio/api-keys" className="transition hover:text-white">
              API
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            <ThemeToggle variant="pill" />
            <Link
              href="/login"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-300 transition hover:text-white"
            >
              Sign in
            </Link>
            <Link
              href="/studio"
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200"
            >
              <span>Open Studio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero + Live Playground */}
      <section id="playground" className="relative overflow-hidden border-b border-white/10">
        <div className="pointer-events-none absolute inset-x-0 -top-40 h-96 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.22),transparent_65%)]" />
        <div className="mx-auto max-w-6xl px-4 pb-20 pt-14 sm:px-6 sm:pt-20">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Local-First AI Voice Platform • English & Hindi Ready</span>
            </div>
            <h1 className="text-4xl font-bold tracking-tight text-white sm:text-6xl">
              Studio-grade AI voices,{" "}
              <span className="bg-gradient-to-r from-indigo-400 via-violet-400 to-cyan-300 bg-clip-text text-transparent">
                running under your control
              </span>
            </h1>
            <p className="mt-5 text-base leading-relaxed text-zinc-400 sm:text-lg">
              Synthesize natural narration, clone voices with quality checks and consent gating,
              and ship voice-enabled apps using a clean ElevenLabs-compatible REST API.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/studio"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400"
              >
                <span>Launch Speech Studio</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold text-zinc-200 transition hover:bg-white/10"
              >
                <span>Try with 10,000 Free Credits</span>
              </Link>
            </div>
          </div>

          <div className="mx-auto mt-12 max-w-4xl">
            <LandingPlayground />
          </div>
        </div>
      </section>

      {/* Feature Showcase */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="mb-12 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
            Platform Architecture
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Everything you need for voice generation & cloning
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400 sm:text-base">
            Designed with a clean Next.js dashboard and a dedicated Python FastAPI + FFmpeg audio
            worker backed by PostgreSQL, Redis, and S3 storage.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-2xl border border-white/10 bg-[#111116] p-6 transition hover:border-indigo-500/40"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/25 bg-indigo-500/10 text-indigo-400">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-white">{feat.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">{feat.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="border-t border-white/10 bg-[#0c0c10] py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
              Transparent Credit Plans
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Start free with 10,000 characters
            </h2>
            <p className="mt-3 text-sm text-zinc-400 sm:text-base">
              1 credit = 1 synthesized character. Top up anytime via Stripe (USD) or Razorpay (INR).
            </p>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            {BILLING_PLANS.map((plan) => (
              <div
                key={plan.id}
                className={`relative flex flex-col justify-between rounded-2xl border p-6 ${
                  plan.popular
                    ? "border-indigo-500/60 bg-gradient-to-b from-indigo-950/35 to-[#111116] shadow-xl shadow-indigo-950/30"
                    : "border-white/10 bg-[#111116]"
                }`}
              >
                {plan.popular && (
                  <span className="absolute -top-3 right-5 rounded-full bg-indigo-500 px-3 py-0.5 text-[11px] font-semibold text-white">
                    Most Popular
                  </span>
                )}
                <div>
                  <h3 className="text-lg font-semibold text-white">{plan.name}</h3>
                  <p className="mt-1 text-xs text-zinc-400">{plan.description}</p>

                  <div className="mt-5 flex items-baseline gap-2">
                    <span className="text-3xl font-bold text-white">
                      ${(plan.priceUsdCents / 100).toFixed(0)}
                    </span>
                    <span className="text-xs text-zinc-400">
                      / ₹{(plan.priceInrPaise / 100).toLocaleString("en-IN")} •{" "}
                      {plan.credits.toLocaleString()} credits
                    </span>
                  </div>

                  <ul className="mt-6 space-y-2.5 text-sm text-zinc-300">
                    {plan.features.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href="/studio/billing"
                  className={`mt-8 inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                    plan.popular
                      ? "bg-indigo-500 text-white hover:bg-indigo-400"
                      : "border border-white/15 bg-white/5 text-zinc-100 hover:bg-white/10"
                  }`}
                >
                  Choose {plan.name}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 py-8 text-center text-xs text-zinc-500">
        VoxStudio Phase 1 — Next.js + FastAPI + FFmpeg + PostgreSQL + Redis + MinIO
      </footer>
    </div>
  );
}
