"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export type VoxTheme = "dark" | "light";

const STORAGE_KEY = "voxstudio-theme";

function applyThemeToDom(theme: VoxTheme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.remove("dark", "light");
  root.classList.add(theme);
  root.style.colorScheme = theme;
}

export function getInitialTheme(): VoxTheme {
  if (typeof window === "undefined") return "dark";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore storage access issues
  }
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

interface ThemeToggleProps {
  variant?: "pill" | "segmented" | "icon";
  className?: string;
}

export function ThemeToggle({ variant = "pill", className = "" }: ThemeToggleProps) {
  const [theme, setTheme] = useState<VoxTheme>("dark");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const sync = () => setTheme(getInitialTheme());
    sync();
    window.addEventListener("vox-theme-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("vox-theme-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setAndBroadcast = (next: VoxTheme) => {
    setTheme(next);
    applyThemeToDom(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage access issues
    }
    window.dispatchEvent(new Event("vox-theme-changed"));
  };

  if (variant === "segmented") {
    const active = mounted ? theme : "dark";
    return (
      <div
        role="group"
        aria-label="Color theme"
        className={`grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-[#0d0d12] p-1 ${className}`}
      >
        <button
          type="button"
          onClick={() => setAndBroadcast("light")}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
            active === "light"
              ? "bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-500/40"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Sun className="h-3.5 w-3.5" />
          <span>Light</span>
        </button>
        <button
          type="button"
          onClick={() => setAndBroadcast("dark")}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
            active === "dark"
              ? "bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-500/40"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Moon className="h-3.5 w-3.5" />
          <span>Dark</span>
        </button>
      </div>
    );
  }

  const nextTheme: VoxTheme = theme === "dark" ? "light" : "dark";

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={() => setAndBroadcast(nextTheme)}
        aria-label={`Switch to ${nextTheme} theme`}
        title={`Switch to ${nextTheme} theme`}
        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 transition hover:bg-white/10 hover:text-white ${className}`}
      >
        {mounted && theme === "light" ? (
          <Moon className="h-4 w-4" />
        ) : (
          <Sun className="h-4 w-4" />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setAndBroadcast(nextTheme)}
      aria-label={`Switch to ${nextTheme} theme`}
      className={`inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white ${className}`}
    >
      {mounted && theme === "light" ? (
        <>
          <Moon className="h-3.5 w-3.5 text-indigo-400" />
          <span>Dark</span>
        </>
      ) : (
        <>
          <Sun className="h-3.5 w-3.5 text-amber-300" />
          <span>Light</span>
        </>
      )}
    </button>
  );
}
