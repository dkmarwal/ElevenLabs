"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";

interface ApiKeyRow {
  id: string;
  name: string;
  keyPrefix: string;
  creditsUsed: number;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export default function ApiKeysPage() {
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [name, setName] = useState("");
  const [newRawKey, setNewRawKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);

  const loadKeys = useCallback(async () => {
    const resp = await fetch("/api/keys", { cache: "no-store" });
    if (resp.ok) {
      const data = await resp.json();
      setKeys(data.keys || []);
    }
  }, []);

  useEffect(() => {
    loadKeys();
  }, [loadKeys]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const resp = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || "Production Key" }),
      });
      const data = await resp.json();
      if (resp.ok) {
        setNewRawKey(data.rawKey);
        setName("");
        await loadKeys();
      }
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    const resp = await fetch(`/api/keys/${id}`, { method: "DELETE" });
    if (resp.ok) await loadKeys();
  };

  const copyKey = async () => {
    if (!newRawKey) return;
    await navigator.clipboard.writeText(newRawKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const curlSnippet = `curl -X POST http://localhost:3000/v1/text-to-speech/aria-en \\
  -H "xi-api-key: ${newRawKey || "vx_live_your_api_key"}" \\
  -H "Content-Type: application/json" \\
  -d '{"text":"Hello from VoxStudio Developer API!","output_format":"mp3"}' \\
  --output speech.mp3`;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Developer API Keys</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Create scoped keys with per-key credit tracking for{" "}
          <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-indigo-300">
            POST /v1/text-to-speech/&#123;voiceId&#125;
          </code>
          .
        </p>
      </div>

      {/* Create Key */}
      <form
        onSubmit={handleCreate}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#111116] p-5"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Key label (e.g. Backend Service, Mobile App)"
          className="min-w-[240px] flex-1 rounded-xl border border-white/10 bg-[#09090d] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          <span>{creating ? "Generating..." : "Create API Key"}</span>
        </button>
      </form>

      {newRawKey && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
          <div className="text-xs font-semibold text-emerald-300">
            Copy your new API key now — it will not be shown again:
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-[#09090d] px-3.5 py-2.5 font-mono text-xs text-white">
            <span className="truncate">{newRawKey}</span>
            <button
              type="button"
              onClick={copyKey}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-sans font-medium text-zinc-200 hover:bg-white/20"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Key List */}
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#111116]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-white/10 bg-[#0d0d12] text-xs uppercase text-zinc-400">
            <tr>
              <th className="px-5 py-3">Name</th>
              <th className="px-5 py-3">Prefix</th>
              <th className="px-5 py-3">Credits Used</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {keys.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-xs text-zinc-500">
                  No API keys created yet.
                </td>
              </tr>
            ) : (
              keys.map((k) => (
                <tr key={k.id}>
                  <td className="px-5 py-3.5 font-medium text-white">
                    <span className="inline-flex items-center gap-2">
                      <KeyRound className="h-3.5 w-3.5 text-indigo-400" />
                      {k.name}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs text-zinc-400">{k.keyPrefix}</td>
                  <td className="px-5 py-3.5 tabular-nums text-zinc-300">
                    {k.creditsUsed.toLocaleString()}
                  </td>
                  <td className="px-5 py-3.5">
                    {k.revokedAt ? (
                      <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] text-rose-300">
                        Revoked
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] text-emerald-300">
                        Active
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {!k.revokedAt && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(k.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Revoke</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Quickstart Snippet */}
      <div className="rounded-2xl border border-white/10 bg-[#111116] p-5">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          cURL Quickstart
        </div>
        <pre className="overflow-x-auto rounded-xl border border-white/10 bg-[#09090d] p-4 font-mono text-xs leading-relaxed text-indigo-200">
          {curlSnippet}
        </pre>
      </div>
    </div>
  );
}
