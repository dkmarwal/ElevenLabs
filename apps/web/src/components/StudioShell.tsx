"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AudioLines,
  AudioWaveform,
  BookOpen,
  Captions,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  CreditCard,
  Film,
  History,
  KeyRound,
  Languages,
  LayoutTemplate,
  LogOut,
  Megaphone,
  Mic,
  Mic2,
  Music,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Volume2,
  Wand2,
} from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

interface SessionState {
  authenticated: boolean;
  user: { id: string; email: string; name: string; role?: "user" | "admin" } | null;
  workspace: {
    id: string;
    name: string;
    plan: string;
    creditBalance: number;
    monthlyQuota: number;
  } | null;
}

const PINNED_ITEMS = [
  { href: "/studio", label: "Text to Speech", icon: Volume2 },
  { href: "/studio/voice-creation", label: "Voice Creation", icon: Mic },
  { href: "/studio/voices", label: "Voice Library", icon: Mic2 },
  { href: "/studio/sound-effects", label: "Sound Effects", icon: Wand2 },
  { href: "/studio/image-video", label: "Image & Video", icon: Film },
  { href: "/studio/voice-isolator", label: "Voice Isolator", icon: AudioLines },
  { href: "/studio/voice-changer", label: "Voice Changer", icon: RefreshCw },
  { href: "/studio/music", label: "Music", icon: Music },
  { href: "/studio/speech-to-text", label: "Speech to Text", icon: Captions },
  { href: "/studio/dubbing", label: "Dubbing", icon: Languages },
];

const MORE_TOOLS_ITEMS = [
  { href: "/studio/templates", label: "Templates", icon: LayoutTemplate },
  { href: "/studio/audio-native", label: "Audio Native", icon: Radio },
  { href: "/studio/productions", label: "Productions", icon: Clapperboard },
  { href: "/studio/audiobooks", label: "Audiobooks", icon: BookOpen },
  { href: "/studio/ads-engine", label: "Ads Engine", icon: Megaphone },
];

const WORKSPACE_ITEMS = [
  { href: "/studio/history", label: "History", icon: History },
  { href: "/studio/api-keys", label: "API Keys", icon: KeyRound },
  { href: "/studio/billing", label: "Billing", icon: CreditCard },
  { href: "/studio/admin", label: "Admin", icon: ShieldCheck, adminOnly: true },
];

export function StudioShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<SessionState | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [moreOpen, setMoreOpen] = useState(() =>
    MORE_TOOLS_ITEMS.some((i) => pathname.startsWith(i.href))
  );

  const loadSession = useCallback(async () => {
    try {
      const resp = await fetch("/api/auth/me", { cache: "no-store" });
      const data = (await resp.json()) as SessionState;
      setSession(data);
    } catch {
      setSession({ authenticated: false, user: null, workspace: null });
    }
  }, []);

  useEffect(() => {
    loadSession();
    const onCreditUpdate = () => loadSession();
    window.addEventListener("vox-credits-updated", onCreditUpdate);
    return () => window.removeEventListener("vox-credits-updated", onCreditUpdate);
  }, [loadSession]);

  useEffect(() => {
    if (MORE_TOOLS_ITEMS.some((i) => pathname.startsWith(i.href))) {
      setMoreOpen(true);
    }
  }, [pathname]);

  const handleDemoSignIn = async () => {
    setDemoLoading(true);
    try {
      const resp = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demo: true }),
      });
      if (resp.ok) {
        await loadSession();
        router.refresh();
      }
    } finally {
      setDemoLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setSession({ authenticated: false, user: null, workspace: null });
    router.push("/login");
  };

  if (session === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b] text-sm text-zinc-400">
        Loading VoxStudio workspace...
      </div>
    );
  }

  if (!session.authenticated || !session.workspace) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center bg-[#09090b] px-4">
        <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
          <ThemeToggle variant="pill" />
        </div>
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111116] p-7 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400">
            <AudioWaveform className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-white">Sign in to VoxStudio</h1>
          <p className="mt-2 text-sm text-zinc-400">
            Access Speech Synthesis, Voice Creation, Sound Effects, Dubbing, and Studio tools with
            10,000 free credits.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <button
              type="button"
              onClick={handleDemoSignIn}
              disabled={demoLoading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              <span>{demoLoading ? "Starting workspace..." : "Enter 1-Click Demo Workspace"}</span>
            </button>
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-white/10"
            >
              Sign in or Create Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const ws = session.workspace;
  const pct = Math.max(
    0,
    Math.min(100, Math.round((ws.creditBalance / Math.max(1, ws.monthlyQuota)) * 100))
  );

  const renderNavLink = (item: {
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }) => {
    const Icon = item.icon;
    const active = item.href === "/studio" ? pathname === "/studio" : pathname.startsWith(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition ${
          active
            ? "bg-indigo-500/15 text-white ring-1 ring-indigo-500/40"
            : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
        }`}
      >
        <Icon className={`h-4 w-4 shrink-0 ${active ? "text-indigo-400" : ""}`} />
        <span>{item.label}</span>
      </Link>
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#09090b] text-zinc-100 md:flex-row">
      <aside className="flex w-full shrink-0 flex-col justify-between border-b border-white/10 bg-[#0d0d12] p-3.5 md:w-64 md:border-b-0 md:border-r">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 px-2 pt-1">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600">
                <AudioWaveform className="h-4 w-4 text-white" />
              </div>
              <div>
                <div className="text-sm font-bold text-white">VoxStudio</div>
                <div className="text-[11px] capitalize text-zinc-400">{ws.plan} Plan</div>
              </div>
            </Link>
            <ThemeToggle variant="icon" className="md:hidden" />
          </div>

          <div className="space-y-1">
            <div className="hidden px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 md:block">
              Pinned Tools
            </div>
            <nav className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
              {PINNED_ITEMS.map(renderNavLink)}

              <div className="hidden md:block">
                <button
                  type="button"
                  onClick={() => setMoreOpen((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13px] font-medium text-zinc-400 transition hover:bg-white/5 hover:text-zinc-200"
                >
                  <span>More tools</span>
                  {moreOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
                {moreOpen && (
                  <div className="mt-1 space-y-0.5 border-l border-white/10 pl-2 ml-3">
                    {MORE_TOOLS_ITEMS.map(renderNavLink)}
                  </div>
                )}
              </div>
            </nav>

            {/* Mobile horizontal strip for More Tools + Workspace */}
            <nav className="flex gap-1 overflow-x-auto pb-1 md:hidden">
              {MORE_TOOLS_ITEMS.map(renderNavLink)}
              {WORKSPACE_ITEMS.filter((i) => !i.adminOnly || session.user?.role === "admin").map(
                renderNavLink
              )}
            </nav>
          </div>

          <div className="hidden space-y-1 border-t border-white/10 pt-3 md:block">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Workspace
            </div>
            {WORKSPACE_ITEMS.filter((i) => !i.adminOnly || session.user?.role === "admin").map(
              renderNavLink
            )}
          </div>
        </div>

        <div className="mt-4 hidden space-y-3 md:block">
          <ThemeToggle variant="segmented" />

          <div className="rounded-xl border border-white/10 bg-[#13131a] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Credits Remaining</span>
              <span className="font-semibold tabular-nums text-white">
                {ws.creditBalance.toLocaleString()}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-400 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
            <Link
              href="/studio/billing"
              className="mt-2.5 inline-block text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
            >
              Manage credits &amp; plans →
            </Link>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#13131a] px-3 py-2.5">
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-white">{session.user?.name}</div>
              <div className="truncate text-[11px] text-zinc-500">{session.user?.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-8">{children}</main>
    </div>
  );
}
