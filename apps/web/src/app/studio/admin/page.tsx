"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Coins,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  Users,
  X,
} from "lucide-react";

interface AdminClientRow {
  workspaceId: string;
  workspaceName: string;
  slug: string;
  plan: string;
  creditBalance: number;
  monthlyQuota: number;
  createdAt: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: "user" | "admin";
  generationsCount: number;
  creditsConsumed: number;
  durationMs: number;
  customVoicesCount: number;
  activeKeysCount: number;
}

interface AdminSummary {
  totalClients: number;
  totalCreditsAvailable: number;
  totalCreditsConsumed: number;
  totalGenerations: number;
  totalDurationMs: number;
  totalCustomVoices: number;
  totalActiveKeys: number;
}

interface AdminTxRow {
  id: string;
  workspaceId: string;
  workspaceName: string;
  userEmail: string;
  type: string;
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}

export default function AdminPage() {
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [clients, setClients] = useState<AdminClientRow[]>([]);
  const [transactions, setTransactions] = useState<AdminTxRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Manage Client Modal
  const [selectedClient, setSelectedClient] = useState<AdminClientRow | null>(null);
  const [creditDelta, setCreditDelta] = useState("25000");
  const [reason, setReason] = useState("Admin token grant");
  const [editPlan, setEditPlan] = useState("creator");
  const [editQuota, setEditQuota] = useState("100000");
  const [editRole, setEditRole] = useState<"user" | "admin">("user");
  const [modalError, setModalError] = useState<string | null>(null);

  // Create Client Modal
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newPlan, setNewPlan] = useState("creator");
  const [newCredits, setNewCredits] = useState("50000");
  const [newRole, setNewRole] = useState<"user" | "admin">("user");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      const resp = await fetch(`/api/admin/clients?${params.toString()}`, { cache: "no-store" });
      if (resp.status === 403 || resp.status === 401) {
        setForbidden(true);
        return;
      }
      const data = await resp.json();
      setSummary(data.summary);
      setClients(data.clients || []);
      setTransactions(data.recentTransactions || []);
      setForbidden(false);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const quickGrant = async (client: AdminClientRow, amount: number) => {
    setBusyId(`${client.workspaceId}:${amount}`);
    setToast(null);
    try {
      const resp = await fetch(`/api/admin/clients/${client.workspaceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creditDelta: amount,
          reason: `Admin quick top-up (+${amount.toLocaleString()} tokens)`,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed to grant tokens");
      setToast(
        `Added +${amount.toLocaleString()} tokens to ${client.userName} (new balance: ${data.creditBalance.toLocaleString()}).`
      );
      await loadData();
      window.dispatchEvent(new Event("vox-credits-updated"));
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Failed to update tokens");
    } finally {
      setBusyId(null);
    }
  };

  const openManageModal = (client: AdminClientRow) => {
    setSelectedClient(client);
    setCreditDelta("25000");
    setReason("Admin token allocation");
    setEditPlan(client.plan);
    setEditQuota(String(client.monthlyQuota));
    setEditRole(client.userRole);
    setModalError(null);
  };

  const handleSaveManage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    setBusyId(selectedClient.workspaceId);
    setModalError(null);
    try {
      const deltaNum = Number(creditDelta || 0);
      const quotaNum = Number(editQuota || selectedClient.monthlyQuota);

      const resp = await fetch(`/api/admin/clients/${selectedClient.workspaceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creditDelta: Number.isFinite(deltaNum) ? deltaNum : 0,
          reason,
          plan: editPlan,
          monthlyQuota: Number.isFinite(quotaNum) && quotaNum > 0 ? quotaNum : undefined,
          role: editRole,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Update failed");

      setToast(`Updated ${selectedClient.userName}'s workspace & token balance.`);
      setSelectedClient(null);
      await loadData();
      window.dispatchEvent(new Event("vox-credits-updated"));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not update client");
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const resp = await fetch("/api/admin/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          password: newPassword,
          plan: newPlan,
          startingCredits: Number(newCredits || 25000),
          role: newRole,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not create client");

      setShowCreate(false);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setToast(`Created client ${data.user.name} (${data.user.email}).`);
      await loadData();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create client");
    } finally {
      setCreating(false);
    }
  };

  if (forbidden) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center">
        <ShieldCheck className="mx-auto mb-3 h-8 w-8 text-rose-300" />
        <h1 className="text-lg font-bold text-white">Admin Access Required</h1>
        <p className="mt-2 text-sm text-rose-200/90">
          Your current account does not have admin privileges. Sign in with an admin account to
          manage clients and token quotas.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Admin Console</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Manage client workspaces, grant or deduct tokens, adjust plans, and audit usage.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateError(null);
            setShowCreate(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400"
        >
          <UserPlus className="h-4 w-4" />
          <span>New Client Account</span>
        </button>
      </div>

      {toast && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {toast}
          </span>
          <button type="button" onClick={() => setToast(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Summary KPIs */}
      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-[#111116] p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Client Workspaces</span>
              <Users className="h-4 w-4 text-indigo-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-white">
              {summary.totalClients}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              {summary.totalActiveKeys} active API keys • {summary.totalCustomVoices} cloned voices
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#111116] p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Available Client Tokens</span>
              <Coins className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-white">
              {summary.totalCreditsAvailable.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">Across all workspaces</div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#111116] p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Total Tokens Used</span>
              <Activity className="h-4 w-4 text-violet-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-white">
              {summary.totalCreditsConsumed.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              {summary.totalGenerations} total clips
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#111116] p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Audio Synthesized</span>
              <ShieldCheck className="h-4 w-4 text-cyan-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-white">
              {(summary.totalDurationMs / 60000).toFixed(1)} min
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">Normalized -16 LUFS</div>
          </div>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search clients by name, email, workspace, or plan..."
          className="w-full rounded-xl border border-white/10 bg-[#111116] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
        />
      </div>

      {/* Clients Table */}
      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#111116]">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-white/10 bg-[#0d0d12] text-xs uppercase text-zinc-400">
            <tr>
              <th className="px-5 py-3">Client &amp; Workspace</th>
              <th className="px-5 py-3">Plan / Quota</th>
              <th className="px-5 py-3">Tokens Left</th>
              <th className="px-5 py-3">Usage</th>
              <th className="px-5 py-3 text-right">Quick Top-Up &amp; Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-xs text-zinc-400">
                  Loading client workspaces...
                </td>
              </tr>
            ) : clients.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-xs text-zinc-500">
                  No matching clients found.
                </td>
              </tr>
            ) : (
              clients.map((c) => (
                <tr key={c.workspaceId} className="hover:bg-white/[0.02]">
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">{c.userName}</span>
                      {c.userRole === "admin" && (
                        <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                          Admin
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-400">{c.userEmail}</div>
                    <div className="text-[11px] text-zinc-500">{c.workspaceName}</div>
                  </td>
                  <td className="px-5 py-3.5">
                    <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-medium capitalize text-zinc-200">
                      {c.plan}
                    </span>
                    <div className="mt-1 text-[11px] text-zinc-500">
                      Quota: {c.monthlyQuota.toLocaleString()}
                    </div>
                  </td>
                  <td className="px-5 py-3.5">
                    <div
                      className={`font-mono text-sm font-bold ${
                        c.creditBalance < 1000 ? "text-amber-300" : "text-emerald-300"
                      }`}
                    >
                      {c.creditBalance.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Used: {c.creditsConsumed.toLocaleString()}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-xs text-zinc-300">
                    <div>{c.generationsCount} clips</div>
                    <div className="text-[11px] text-zinc-500">
                      {c.customVoicesCount} voices • {c.activeKeysCount} keys
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => quickGrant(c, 10000)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        <Plus className="h-3 w-3" />
                        <span>10k</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => quickGrant(c, 50000)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        <Plus className="h-3 w-3" />
                        <span>50k</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openManageModal(c)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-zinc-100 hover:bg-white/10"
                      >
                        <SlidersHorizontal className="h-3 w-3 text-indigo-400" />
                        <span>Manage</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Audit Ledger */}
      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#111116]">
        <div className="border-b border-white/10 px-5 py-3.5 text-sm font-semibold text-white">
          Recent Platform Token Ledger
        </div>
        <table className="w-full min-w-[700px] text-left text-xs">
          <thead className="border-b border-white/10 bg-[#0d0d12] uppercase text-zinc-400">
            <tr>
              <th className="px-5 py-3">Client</th>
              <th className="px-5 py-3">Type</th>
              <th className="px-5 py-3">Change</th>
              <th className="px-5 py-3">Balance After</th>
              <th className="px-5 py-3">Description</th>
              <th className="px-5 py-3">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {transactions.map((tx) => (
              <tr key={tx.id}>
                <td className="px-5 py-2.5 text-zinc-200">{tx.userEmail}</td>
                <td className="px-5 py-2.5">
                  <span className="rounded bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300">
                    {tx.type}
                  </span>
                </td>
                <td
                  className={`px-5 py-2.5 font-mono font-semibold ${
                    tx.amount >= 0 ? "text-emerald-400" : "text-rose-300"
                  }`}
                >
                  {tx.amount >= 0 ? `+${tx.amount.toLocaleString()}` : tx.amount.toLocaleString()}
                </td>
                <td className="px-5 py-2.5 tabular-nums text-zinc-300">
                  {tx.balanceAfter.toLocaleString()}
                </td>
                <td className="px-5 py-2.5 text-zinc-400">{tx.description}</td>
                <td className="px-5 py-2.5 text-zinc-500">
                  {new Date(tx.createdAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Manage Client Modal */}
      {selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121218] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">Manage {selectedClient.userName}</h2>
                <p className="text-xs text-zinc-400">
                  {selectedClient.userEmail} • Current balance:{" "}
                  {selectedClient.creditBalance.toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveManage} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">
                  Token Adjustment (+ to add, - to deduct, 0 for none)
                </label>
                <input
                  type="number"
                  value={creditDelta}
                  onChange={(e) => setCreditDelta(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-zinc-400">Adjustment Note</label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Monthly client top-up"
                  className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Plan Tier</label>
                  <select
                    value={editPlan}
                    onChange={(e) => setEditPlan(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="starter">Starter</option>
                    <option value="creator">Creator</option>
                    <option value="pro">Pro</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Monthly Quota</label>
                  <input
                    type="number"
                    min={1000}
                    value={editQuota}
                    onChange={(e) => setEditQuota(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-zinc-400">Account Role</label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value === "admin" ? "admin" : "user")}
                  className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="user">Client User</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              {modalError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {modalError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedClient(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId !== null}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                >
                  {busyId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Apply Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Client Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121218] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">Create Client Account</h2>
                <p className="text-xs text-zinc-400">
                  Onboard a client directly with custom starting tokens and plan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateClient} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Client Name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Acme Media Team"
                  className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-zinc-400">Client Email</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="client@acme.com"
                  className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-zinc-400">Temporary Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Plan</label>
                  <select
                    value={newPlan}
                    onChange={(e) => setNewPlan(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="starter">Starter</option>
                    <option value="creator">Creator</option>
                    <option value="pro">Pro</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Starting Tokens</label>
                  <input
                    type="number"
                    min={0}
                    value={newCredits}
                    onChange={(e) => setNewCredits(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Role</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value === "admin" ? "admin" : "user")}
                    className="w-full rounded-xl border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="user">Client</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>

              {createError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {createError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                >
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{creating ? "Creating..." : "Create Client"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
