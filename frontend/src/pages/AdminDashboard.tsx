import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ChevronLeft,
  FileText,
  Headset,
  Inbox,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageSquareText,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";

import {
  getAdminSummary,
  getAgents,
  createAgent,
  updateAgent,
  deleteAgent,
  getAgentToken,
  getStoredAgentUser,
  clearAgentSession,
  extractApiError,
  type AdminSummary,
  type AgentAdminRecord,
} from "../lib/api";

type ActiveTab = "summary" | "agents";

function stateLabel(state: AdminSummary["recentTickets"][number]["state"]): string {
  if (state === "taken") return "Diambil agent";
  if (state === "esc") return "Menunggu agent";
  return "Otomatis (AI)";
}

function stateColor(state: string): string {
  if (state === "taken") return "bg-sky-100 text-sky-700";
  if (state === "esc") return "bg-amber-100 text-amber-700";
  return "bg-slate-100 text-slate-600";
}

function statusColor(status: "OPEN" | "CLOSED"): string {
  return status === "OPEN"
    ? "bg-emerald-100 text-emerald-700"
    : "bg-slate-200 text-slate-600";
}

const stateCounts = [
  { key: "ai", label: "Otomatis (AI)", icon: Bot, className: "bg-slate-100 text-slate-600" },
  { key: "esc", label: "Menunggu agent", icon: Lock, className: "bg-amber-100 text-amber-700" },
  { key: "taken", label: "Diambil agent", icon: Headset, className: "bg-sky-100 text-sky-700" },
] as const;

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [agentUser] = useState(() => getStoredAgentUser());
  const token = getAgentToken();

  const [tab, setTab] = useState<ActiveTab>("summary");
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [summaryError, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [agents, setAgents] = useState<AgentAdminRecord[]>([]);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AgentAdminRecord | null>(null);

  const handleAuthFailure = useCallback(() => {
    clearAgentSession();
    navigate("/agent-login");
  }, [navigate]);

  const isAdmin = agentUser?.role === "ADMIN";

  const fetchSummary = useCallback(() => {
    setLoading(true);
    setError(null);
    getAdminSummary()
      .then(setSummary)
      .catch((err: unknown) => {
        const message = extractApiError(err);
        if (message.includes("autentikasi") || message.includes("Admin") || message.includes("Sesi")) {
          handleAuthFailure();
          return;
        }
        setError(message);
      })
      .finally(() => setLoading(false));
  }, [handleAuthFailure]);

  const fetchAgents = useCallback(() => {
    setAgentsLoading(true);
    setAgentsError(null);
    getAgents()
      .then(setAgents)
      .catch((err: unknown) => setAgentsError(extractApiError(err)))
      .finally(() => setAgentsLoading(false));
  }, []);

  useEffect(() => {
    if (!agentUser || !token) {
      navigate("/agent-login");
      return;
    }
    if (!isAdmin) {
      navigate("/dashboard");
      return;
    }
    fetchSummary();
    fetchAgents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!agentUser || !token || !isAdmin) return null;

  const maxDaily = summary
    ? Math.max(1, ...summary.last7Days.map((d) => Math.max(d.created, d.closed)))
    : 1;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <Header
        profile={agentUser}
        onLogout={() => {
          clearAgentSession();
          navigate("/agent-login");
        }}
      />
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-5 flex flex-col gap-5">
        <div className="flex rounded-xl bg-white border border-slate-200 p-1 text-xs font-semibold self-start">
          <TabButton
            active={tab === "summary"}
            onClick={() => setTab("summary")}
            icon={<LayoutDashboard className="w-3.5 h-3.5" />}
            label="Ringkasan"
          />
          <TabButton
            active={tab === "agents"}
            onClick={() => setTab("agents")}
            icon={<Users className="w-3.5 h-3.5" />}
            label="Kelola Agent"
          />
        </div>

        {tab === "summary" && (
          <SummaryView
            summary={summary}
            loading={loading}
            error={summaryError}
            onRetry={fetchSummary}
            maxDaily={maxDaily}
          />
        )}

        {tab === "agents" && (
          <AgentsView
            agents={agents}
            loading={agentsLoading}
            error={agentsError}
            onRetry={fetchAgents}
            currentUserId={agentUser.id}
            onAdd={() => {
              setEditing(null);
              setFormOpen(true);
            }}
            onEdit={(agent) => {
              setEditing(agent);
              setFormOpen(true);
            }}
            onDelete={async (agent) => {
              if (!window.confirm(`Hapus agent ${agent.name}?`)) return;
              try {
                await deleteAgent(agent.id);
                setAgents((prev) => prev.filter((a) => a.id !== agent.id));
              } catch (err) {
                setAgentsError(extractApiError(err));
              }
            }}
          />
        )}
      </main>

      {formOpen && (
        <AgentFormModal
          initial={editing}
          onClose={() => setFormOpen(false)}
          onSaved={async (agent) => {
            if (editing) {
              setAgents((prev) => prev.map((a) => (a.id === agent.id ? agent : a)));
            } else {
              setAgents((prev) => [agent, ...prev]);
            }
            setFormOpen(false);
          }}
          onError={setAgentsError}
        />
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition ${
        active
          ? "bg-sky-600 text-white shadow-sm"
          : "text-slate-500 hover:text-slate-700"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function Header({
  profile,
  onLogout,
}: {
  profile: { name: string };
  onLogout: () => void;
}) {
  return (
    <header className="bg-white border-b border-slate-200 shrink-0">
      <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-800 text-white">
            <LayoutDashboard className="w-5 h-5" />
          </span>
          <div>
            <p className="font-bold text-slate-900 leading-tight">
              Dashboard Admin
            </p>
            <p className="text-xs text-slate-400 leading-tight">
              {profile.name} · Ringkasan tiket & master data agent
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"
          >
            <ChevronLeft className="w-4 h-4" />
            Dashboard Agent
          </Link>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-red-600"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </div>
    </header>
  );
}

function SummaryView({
  summary,
  loading,
  error,
  onRetry,
  maxDaily,
}: {
  summary: AdminSummary | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  maxDaily: number;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 justify-center py-20 text-sm text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin" /> Memuat ringkasan...
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
        <div className="flex items-center gap-2 min-w-0">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span className="truncate">{error ?? "Data tidak tersedia."}</span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 font-semibold text-red-700 hover:text-red-900 shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Ulangi
        </button>
      </div>
    );
  }

  return (
    <>
      <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <StatCard icon={Inbox} label="Total Tiket" value={summary.counts.total} tone="text-slate-900" />
        <StatCard icon={MessageSquareText} label="Tiket Dibuka" value={summary.counts.open} tone="text-emerald-600" />
        <StatCard icon={CheckCircle2} label="Tiket Ditutup" value={summary.counts.closed} tone="text-slate-500" />
        <StatCard icon={Users} label="User Terdaftar" value={summary.counts.users} tone="text-sky-600" />
        <StatCard icon={Mail} label="Total Pesan" value={summary.counts.messages} tone="text-indigo-500" />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <LayoutDashboard className="w-4 h-4 text-sky-600" />
            Status Tiket Aktif
          </h2>
          <div className="mt-4 space-y-3">
            {stateCounts.map(({ key, label, icon: Icon, className }) => (
              <div key={key} className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2.5">
                <span className={`inline-flex items-center gap-2 text-xs font-semibold ${className} rounded-full px-2.5 py-1`}>
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </span>
                <span className="text-lg font-bold text-slate-900">{summary.counts.byState[key]}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 lg:col-span-2">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-sky-600" />
            Tiket 7 Hari Terakhir
          </h2>
          <div className="mt-4">
            <div className="flex h-40 items-end justify-between gap-2">
              {summary.last7Days.map((day) => (
                <div key={day.date} className="flex-1 flex flex-col items-center gap-1" title={`${day.date} — dibuka ${day.created}, ditutup ${day.closed}`}>
                  <div className="w-full flex items-end justify-center gap-0.5 h-32">
                    <div
                      className="w-1/3 rounded-t bg-sky-500"
                      style={{ height: `${Math.round((day.created / maxDaily) * 100)}%` }}
                    />
                    <div
                      className="w-1/3 rounded-t bg-slate-300"
                      style={{ height: `${Math.round((day.closed / maxDaily) * 100)}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-slate-400">{day.date.slice(5)}</span>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-4 text-[11px] text-slate-400">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" /> Dibuka
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-300" /> Ditutup
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Headset className="w-4 h-4 text-sky-600" />
            Ringkasan per Agent
          </h2>
          {summary.agentSummary.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">Belum ada tiket yang ditangani agent.</p>
          ) : (
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-400 border-b border-slate-100">
                  <th className="py-2 font-medium">Agent</th>
                  <th className="py-2 font-medium text-right">Total</th>
                  <th className="py-2 font-medium text-right">Dibuka</th>
                  <th className="py-2 font-medium text-right">Ditutup</th>
                </tr>
              </thead>
              <tbody>
                {summary.agentSummary.map((agent) => (
                  <tr key={agent.name} className="border-b border-slate-50 last:border-0">
                    <td className="py-2.5 font-medium text-slate-800">{agent.name}</td>
                    <td className="py-2.5 text-right font-bold text-slate-900">{agent.total}</td>
                    <td className="py-2.5 text-right text-emerald-600">{agent.open}</td>
                    <td className="py-2.5 text-right text-slate-500">{agent.closed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-sky-600" />
            Tiket Terbaru
          </h2>
          {summary.recentTickets.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">Belum ada tiket.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {summary.recentTickets.map((ticket) => (
                <li key={ticket.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">Tiket #{ticket.token.slice(0, 8)}</span>
                    <div className="flex items-center gap-1.5">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusColor(ticket.status)}`}>{ticket.status}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${stateColor(ticket.state)}`}>{stateLabel(ticket.state)}</span>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 line-clamp-1">{ticket.issueDescription}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {ticket.registeredUser.name} · {ticket._count.messages} pesan
                    {ticket.handledBy ? ` · ${ticket.handledBy}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}

function AgentsView({
  agents,
  loading,
  error,
  onRetry,
  currentUserId,
  onAdd,
  onEdit,
  onDelete,
}: {
  agents: AgentAdminRecord[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  currentUserId: string;
  onAdd: () => void;
  onEdit: (agent: AgentAdminRecord) => void;
  onDelete: (agent: AgentAdminRecord) => void;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Users className="w-4 h-4 text-sky-600" />
          Daftar Agent
        </h2>
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-sky-700"
        >
          <Plus className="w-4 h-4" />
          Tambah Agent
        </button>
      </div>

      {error && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <span className="truncate">{error}</span>
          <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-semibold text-red-700 hover:text-red-900 shrink-0">
            <RefreshCw className="w-3.5 h-3.5" /> Ulangi
          </button>
        </div>
      )}

      {loading && !error && (
        <div className="flex items-center gap-2 justify-center py-10 text-sm text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" /> Memuat agent...
        </div>
      )}

      {!loading && !error && agents.length === 0 && (
        <p className="mt-4 text-sm text-slate-400">Belum ada agent. Tambahkan agent pertama.</p>
      )}

      {!loading && !error && agents.length > 0 && (
        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-400 border-b border-slate-100">
              <th className="py-2 font-medium">Agent</th>
              <th className="py-2 font-medium">Role</th>
              <th className="py-2 font-medium">Status</th>
              <th className="py-2 font-medium text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {agents.map((agent) => (
              <tr key={agent.id} className="border-b border-slate-50 last:border-0">
                <td className="py-2.5">
                  <p className="font-medium text-slate-800">
                    {agent.name}
                    {agent.id === currentUserId && <span className="ml-1.5 text-[10px] font-semibold text-sky-600">(Anda)</span>}
                  </p>
                  <p className="text-xs text-slate-400">{agent.email}</p>
                </td>
                <td className="py-2.5">
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    agent.role === "ADMIN" ? "bg-slate-800 text-white" : "bg-sky-100 text-sky-700"
                  }`}>
                    {agent.role === "ADMIN" ? <Shield className="w-3 h-3" /> : <Headset className="w-3 h-3" />}
                    {agent.role}
                  </span>
                </td>
                <td className="py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    agent.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-500"
                  }`}>
                    {agent.active ? "Aktif" : "Nonaktif"}
                  </span>
                </td>
                <td className="py-2.5">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onEdit(agent)}
                      className="text-xs font-semibold text-sky-600 hover:text-sky-800"
                    >
                      Edit
                    </button>
                    {agent.id !== currentUserId && (
                      <button
                        type="button"
                        onClick={() => onDelete(agent)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function AgentFormModal({
  initial,
  onClose,
  onSaved,
  onError,
}: {
  initial: AgentAdminRecord | null;
  onClose: () => void;
  onSaved: (agent: AgentAdminRecord) => void;
  onError: (message: string) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [role, setRole] = useState<"AGENT" | "ADMIN">(initial?.role ?? "AGENT");
  const [active, setActive] = useState(initial?.active ?? true);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || (!initial && !email.trim()) || (!initial && password.length < 6)) {
      setError("Nama, email, dan password (min. 6 karakter) wajib diisi.");
      return;
    }
    if (initial && password && password.length < 6) {
      setError("Password baru minimal 6 karakter.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (initial) {
        const updated = await updateAgent(initial.id, {
          name: name.trim(),
          role,
          active,
          ...(password ? { password } : {}),
        });
        onSaved(updated);
      } else {
        const created = await createAgent({
          email: email.trim(),
          name: name.trim(),
          password,
          role,
        });
        onSaved(created);
      }
    } catch (err) {
      const message = extractApiError(err);
      setError(message);
      onError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-sky-600" />
            {initial ? "Edit Agent" : "Tambah Agent"}
          </h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{error}</p>
            </div>
          )}

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Nama</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama lengkap agent" className={inputClass} />
          </label>

          {!initial && (
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@helpdesk.example.com" className={inputClass} />
            </label>
          )}
          {initial && (
            <p className="text-xs text-slate-400">Email: {initial.email}</p>
          )}

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              {initial ? "Password baru (kosongkan jika tidak diganti)" : "Password"}
            </span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimal 6 karakter" className={inputClass} />
          </label>

          <div className="flex items-center justify-between gap-3">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Role</span>
              <select value={role} onChange={(e) => setRole(e.target.value as "AGENT" | "ADMIN")} className={inputClass}>
                <option value="AGENT">Agent</option>
                <option value="ADMIN">Admin</option>
              </select>
            </label>
            <label className="flex items-center gap-2 pt-6 text-sm text-slate-700">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
              Aktif
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {saving ? "Menyimpan..." : "Simpan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30";

function StatCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof Inbox;
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 px-4 py-4">
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <p className={`text-3xl font-bold leading-none ${tone}`}>{value}</p>
        <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-100 text-slate-400">
          <Icon className="w-5 h-5" />
        </span>
      </div>
    </div>
  );
}