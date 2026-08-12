import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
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
  Mail,
  MessageSquareText,
  RefreshCw,
  Users,
} from "lucide-react";

import {
  getAdminSummary,
  extractApiError,
  type AdminSummary,
} from "../lib/api";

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
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchSummary = useCallback(() => {
    setLoading(true);
    setError(null);
    getAdminSummary()
      .then(setSummary)
      .catch((err: unknown) => setError(extractApiError(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const maxDaily = summary
    ? Math.max(1, ...summary.last7Days.map((d) => Math.max(d.created, d.closed)))
    : 1;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <Header />
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-5 flex flex-col gap-5">
        {loading && (
          <div className="flex items-center gap-2 justify-center py-20 text-sm text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin" /> Memuat ringkasan...
          </div>
        )}

        {!loading && error && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span className="truncate">{error}</span>
            </div>
            <button
              type="button"
              onClick={fetchSummary}
              className="inline-flex items-center gap-1 font-semibold text-red-700 hover:text-red-900 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Ulangi
            </button>
          </div>
        )}

        {!loading && !error && summary && (
          <>
            <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <StatCard
                icon={Inbox}
                label="Total Tiket"
                value={summary.counts.total}
                tone="text-slate-900"
              />
              <StatCard
                icon={MessageSquareText}
                label="Tiket Dibuka"
                value={summary.counts.open}
                tone="text-emerald-600"
              />
              <StatCard
                icon={CheckCircle2}
                label="Tiket Ditutup"
                value={summary.counts.closed}
                tone="text-slate-500"
              />
              <StatCard
                icon={Users}
                label="User Terdaftar"
                value={summary.counts.users}
                tone="text-sky-600"
              />
              <StatCard
                icon={Mail}
                label="Total Pesan"
                value={summary.counts.messages}
                tone="text-indigo-500"
              />
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Statistik tiket per state */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <LayoutDashboard className="w-4 h-4 text-sky-600" />
                  Status Tiket Aktif
                </h2>
                <div className="mt-4 space-y-3">
                  {stateCounts.map(({ key, label, icon: Icon, className }) => (
                    <div
                      key={key}
                      className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2.5"
                    >
                      <span
                        className={`inline-flex items-center gap-2 text-xs font-semibold ${className} rounded-full px-2.5 py-1`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {label}
                      </span>
                      <span className="text-lg font-bold text-slate-900">
                        {summary.counts.byState[key]}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tiket per hari (7 hari terakhir) */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 lg:col-span-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-sky-600" />
                  Tiket 7 Hari Terakhir
                </h2>
                <div className="mt-4">
                  <div className="flex h-40 items-end justify-between gap-2">
                    {summary.last7Days.map((day) => (
                      <div
                        key={day.date}
                        className="flex-1 flex flex-col items-center gap-1"
                        title={`${day.date} — dibuka ${day.created}, ditutup ${day.closed}`}
                      >
                        <div className="w-full flex items-end justify-center gap-0.5 h-32">
                          <div
                            className="w-1/3 rounded-t bg-sky-500"
                            style={{
                              height: `${Math.round((day.created / maxDaily) * 100)}%`,
                            }}
                          />
                          <div
                            className="w-1/3 rounded-t bg-slate-300"
                            style={{
                              height: `${Math.round((day.closed / maxDaily) * 100)}%`,
                            }}
                          />
                        </div>
                        <span className="text-[10px] text-slate-400">
                          {day.date.slice(5)}
                        </span>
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
              {/* Ringkasan per agent */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Headset className="w-4 h-4 text-sky-600" />
                  Ringkasan per Agent
                </h2>
                {summary.agentSummary.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-400">
                    Belum ada tiket yang ditangani agent.
                  </p>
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
                        <tr
                          key={agent.name}
                          className="border-b border-slate-50 last:border-0"
                        >
                          <td className="py-2.5 font-medium text-slate-800">
                            {agent.name}
                          </td>
                          <td className="py-2.5 text-right font-bold text-slate-900">
                            {agent.total}
                          </td>
                          <td className="py-2.5 text-right text-emerald-600">
                            {agent.open}
                          </td>
                          <td className="py-2.5 text-right text-slate-500">
                            {agent.closed}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Tiket terbaru */}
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
                          <span className="text-xs font-bold text-slate-800">
                            Tiket #{ticket.token.slice(0, 8)}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusColor(ticket.status)}`}
                            >
                              {ticket.status}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${stateColor(ticket.state)}`}
                            >
                              {stateLabel(ticket.state)}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 line-clamp-1">
                          {ticket.issueDescription}
                        </p>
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
        )}
      </main>
    </div>
  );
}

function Header() {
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
              Ringkasan tiket, statistik 7 hari & performa agent
            </p>
          </div>
        </div>
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          <ChevronLeft className="w-4 h-4" />
          Dashboard Agent
        </Link>
      </div>
    </header>
  );
}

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