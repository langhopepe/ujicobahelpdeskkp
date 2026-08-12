import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Bell,
  BotOff,
  CheckCircle2,
  ChevronLeft,
  Headset,
  Inbox,
  LayoutDashboard,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Send,
  UserRound,
  Wifi,
  WifiOff,
} from "lucide-react";

import {
  getOpenTickets,
  extractApiError,
  type AgentTicket,
} from "../lib/api";
import { useAgentSocket } from "../hooks/useAgentSocket";
import type { ChatMessage } from "../hooks/useTicketSocket";
import { MessageList } from "../components/ChatMessageList";

/** State label per ticket in the active list (see backend ticketState). */
function stateLabel(ticket: AgentTicket): string {
  if (ticket.state === "taken") return "Diambil alih agen";
  if (ticket.state === "esc") return "Diminta alih ke agen";
  return "Menunggu alokasi agen";
}

export default function Dashboard() {
  const [tickets, setTickets] = useState<AgentTicket[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [notifiedIds, setNotifiedIds] = useState<Set<string>>(new Set());
  const [agentName, setAgentName] = useState(
    () => localStorage.getItem("helpdesk_agent_name") ?? "",
  );

  useEffect(() => {
    localStorage.setItem("helpdesk_agent_name", agentName);
  }, [agentName]);

  const selectedIdRef = useRef<string | null>(null);
  const ticketsRef = useRef<AgentTicket[]>([]);
  const leaveTicketRef = useRef<(ticketId: string) => void>(() => {});

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    ticketsRef.current = tickets;
  }, [tickets]);

  const fetchList = useCallback(() => {
    setLoadingList(true);
    setListError(null);
    getOpenTickets()
      .then((data) => setTickets(data))
      .catch((err: unknown) => setListError(extractApiError(err)))
      .finally(() => setLoadingList(false));
  }, []);

  const handleTicketEscalated = useCallback(
    (ticketId: string) => {
      const exists = ticketsRef.current.some((t) => t.id === ticketId);
      setTickets((prev) =>
        prev.map((t) => (t.id === ticketId ? { ...t, state: "esc" } : t)),
      );
      setNotifiedIds((prev) => {
        const next = new Set(prev);
        next.add(ticketId);
        return next;
      });
      if (!exists) fetchList();
    },
    [fetchList],
  );

  const handleTicketClosed = useCallback((ticketId: string) => {
    setTickets((prev) => prev.filter((t) => t.id !== ticketId));
    setNotifiedIds((prev) => {
      const next = new Set(prev);
      next.delete(ticketId);
      return next;
    });
    if (selectedIdRef.current === ticketId) {
      leaveTicketRef.current(ticketId);
      setSelectedId(null);
    }
  }, []);

  const {
    status,
    errorMessage,
    messages,
    active,
    joinTicket,
    leaveTicket,
    takeOver,
    closeTicket,
    sendMessage,
    reconnect,
  } = useAgentSocket(
    {
      onTicketNew: useCallback((ticket: AgentTicket) => {
        setTickets((prev) => [ticket, ...prev.filter((t) => t.id !== ticket.id)]);
      }, []),
      onTicketEscalated: handleTicketEscalated,
      onTicketClosed: handleTicketClosed,
    },
    agentName,
  );

  useEffect(() => {
    leaveTicketRef.current = leaveTicket;
  }, [leaveTicket]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleSelect = (ticket: AgentTicket) => {
    // An agent can only open a chat AFTER the ticket was escalated to them.
    if (ticket.state === "ai") return;

    if (selectedId && selectedId !== ticket.id) {
      leaveTicket(selectedId);
    }
    setSelectedId(ticket.id);
    setNotifiedIds((prev) => {
      const next = new Set(prev);
      next.delete(ticket.id);
      return next;
    });
    joinTicket(ticket.id);
  };

  const handleTakeOver = (ticketId: string) => {
    takeOver(ticketId);
    setTickets((prev) =>
      prev.map((t) => (t.id === ticketId ? { ...t, state: "taken" } : t)),
    );
  };

  const handleSend = (content: string) => {
    const ok = sendMessage(content);
    if (ok && active) {
      setTickets((prev) =>
        prev.map((t) =>
          t.id === active.ticketId ? { ...t, state: "taken" } : t,
        ),
      );
    }
    return ok;
  };

  return (
    <div className="h-screen flex flex-col bg-slate-100">
      <Header agentName={agentName} onAgentName={setAgentName} />

      <main className="flex-1 min-h-0 w-full max-w-6xl mx-auto px-4 pb-4 flex gap-4">
        {/* Sidebar: daftar tiket aktif */}
        <aside className="w-80 shrink-0 rounded-2xl bg-white border border-slate-200 flex flex-col min-h-0 overflow-hidden">
          <div className="shrink-0 px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Tiket Aktif</h2>
            <div className="flex items-center gap-2">
              {notifiedIds.size > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-700 px-2 py-0.5 text-[11px] font-bold">
                  <Bell className="w-3 h-3" />
                  {notifiedIds.size} tugas
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  status === "connected"
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    status === "connected" ? "bg-emerald-500" : "bg-slate-400"
                  }`}
                />
                {status === "connected" ? "Online" : "Offline"}
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loadingList && (
              <p className="flex items-center gap-2 px-4 py-6 text-sm text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" /> Memuat...
              </p>
            )}

            {!loadingList && listError && (
              <p className="flex items-start gap-2 px-4 py-6 text-sm text-red-600">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                {listError}
              </p>
            )}

            {!loadingList && !listError && tickets.length === 0 && (
              <div className="px-4 py-10 text-center text-slate-400">
                <MessageSquareText className="mx-auto w-8 h-8 mb-2" />
                <p className="text-sm">Belum ada tiket aktif.</p>
              </div>
            )}

            <ul>
              {tickets.map((ticket) => {
                const available = ticket.state !== "ai";
                const isNotified = notifiedIds.has(ticket.id);
                const isSelected = selectedId === ticket.id;
                return (
                  <li key={ticket.id}>
                    <button
                      type="button"
                      onClick={() => handleSelect(ticket)}
                      disabled={!available}
                      className={`w-full text-left px-4 py-3 border-b border-slate-100 transition ${
                        available
                          ? "cursor-pointer hover:bg-slate-50"
                          : "cursor-not-allowed opacity-55"
                      } ${isSelected ? "bg-sky-50" : ""} ${
                        isNotified
                          ? "ring-2 ring-inset ring-amber-300 bg-amber-50"
                          : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800">
                          Tiket #{ticket.token.slice(0, 8)}
                        </span>
                        <span className="flex items-center gap-1 text-[11px] text-slate-400">
                          <MessageSquareText className="w-3 h-3" />
                          {ticket._count.messages}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 flex items-center gap-1">
                        <UserRound className="w-3 h-3 shrink-0" />
                        {ticket.registeredUser.name}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                        {ticket.issueDescription}
                      </p>
                      <p
                        className={`mt-1 flex items-center gap-1 text-[11px] font-medium ${
                          ticket.state === "esc"
                            ? "text-amber-600"
                            : ticket.state === "taken"
                              ? "text-sky-600"
                              : "text-slate-400"
                        }`}
                      >
                        {ticket.state === "esc" && (
                          <Bell className="w-3 h-3" />
                        )}
                        {stateLabel(ticket)}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        {/* Main area: chat */}
        <section className="flex-1 min-w-0 rounded-2xl bg-white border border-slate-200 flex flex-col overflow-hidden">
          {!active ? (
            <EmptyChat />
          ) : (
            <>
              <ChatHeader
                ticket={tickets.find((t) => t.id === active.ticketId)}
                takenOver={active.takenOver}
                closed={active.status === "CLOSED"}
                onTakeOver={() => handleTakeOver(active.ticketId)}
                onClose={() => closeTicket(active.ticketId)}
              />
              <ConnectionBanner status={status} error={errorMessage} onReconnect={reconnect} />
              <MessageScroller messages={messages} />
              <ChatInput
                disabled={status !== "connected" || active.status === "CLOSED"}
                onSend={handleSend}
              />
            </>
          )}
        </section>
      </main>
    </div>
  );
}

function Header({
  agentName,
  onAgentName,
}: {
  agentName: string;
  onAgentName: (value: string) => void;
}) {
  return (
    <header className="bg-white border-b border-slate-200 shrink-0">
      <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-sky-600 text-white">
            <Headset className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="font-bold text-slate-900 leading-tight">
              Dashboard Agent
            </p>
            <p className="text-xs text-slate-400 leading-tight">
              Terima tugas, ambil alih & balas langsung
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            type="text"
            value={agentName}
            onChange={(e) => onAgentName(e.target.value)}
            placeholder="Nama Anda (agent)"
            className="w-40 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
          />
          <Link
            to="/admin"
            className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"
            title="Ringkasan & statistik admin"
          >
            <LayoutDashboard className="w-4 h-4" />
            Admin
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"
          >
            <ChevronLeft className="w-4 h-4" />
            Beranda
          </Link>
        </div>
      </div>
    </header>
  );
}

function EmptyChat() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-3 p-8">
      <span className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-slate-100">
        <Inbox className="w-8 h-8" />
      </span>
      <p className="text-sm text-center max-w-xs">
        Tiket muncul sebagai tugas di sini setelah user meminta alih ke agen
        (atau layanan AI gagal). Anda hanya bisa membuka tiket yang sudah
        dinotifikasi ke Anda.
      </p>
    </div>
  );
}

function ChatHeader({
  ticket,
  takenOver,
  closed,
  onTakeOver,
  onClose,
}: {
  ticket: AgentTicket | undefined;
  takenOver: boolean;
  closed: boolean;
  onTakeOver: () => void;
  onClose: () => void;
}) {
  return (
    <div className="shrink-0 px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-bold text-slate-900 truncate">
          {ticket
            ? `Tiket #${ticket.token.slice(0, 8)} — ${ticket.registeredUser.name}`
            : "Percakapan"}
        </p>
        <p className="text-xs text-slate-400 truncate">
          {ticket?.issueDescription}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          disabled={closed || !ticket}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-offset-1 ${
            closed || !ticket
              ? "bg-slate-100 text-slate-400 cursor-not-allowed"
              : "bg-emerald-600 text-white hover:bg-emerald-700 focus:ring-emerald-400"
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          {closed ? "Tiket Ditutup" : "Resolve/Tutup Tiket"}
        </button>
        <button
          type="button"
          onClick={onTakeOver}
          disabled={takenOver}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-offset-1 ${
            takenOver
              ? "bg-slate-100 text-slate-400 cursor-not-allowed"
              : "bg-amber-500 text-white hover:bg-amber-600 focus:ring-amber-400"
          }`}
        >
          <BotOff className="w-4 h-4" />
          {takenOver ? "AI Dinonaktifkan" : "Ambil Alih Chat"}
        </button>
      </div>
    </div>
  );
}

function MessageScroller({ messages }: { messages: ChatMessage[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  return (
    <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
      {messages.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 gap-2">
          <MessageSquareText className="w-10 h-10" />
          <p className="text-sm">
            Belum ada percakapan.
            <br />
            Tunggu balasan user atau tulis tanggapan Anda.
          </p>
        </div>
      ) : (
        <MessageList messages={messages} viewer="agent" />
      )}
    </div>
  );
}

function ChatInput({
  disabled,
  onSend,
}: {
  disabled: boolean;
  onSend: (content: string) => boolean;
}) {
  const [draft, setDraft] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled) return;
    if (onSend(draft)) setDraft("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!disabled) event.currentTarget.form?.requestSubmit();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="shrink-0 border-t border-slate-200 p-3 flex items-end gap-2"
    >
      <textarea
        rows={1}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={disabled ? "Tunggu koneksi..." : "Ketik balasan untuk user..."}
        disabled={disabled}
        className="flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30 disabled:bg-slate-100 disabled:text-slate-400"
      />
      <button
        type="submit"
        disabled={disabled || !draft.trim()}
        className="inline-flex items-center justify-center rounded-xl bg-sky-600 px-4 py-2.5 text-white shadow-md shadow-sky-600/25 transition hover:bg-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
        aria-label="Kirim pesan"
      >
        <Send className="w-4 h-4" />
      </button>
    </form>
  );
}

function ConnectionBanner({
  status,
  error,
  onReconnect,
}: {
  status: string;
  error: string | null;
  onReconnect: () => void;
}) {
  if (status === "connecting") {
    return (
      <div className="shrink-0 flex items-center gap-2 bg-sky-50 border-b border-sky-100 px-4 py-2 text-xs font-medium text-sky-700">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Menghubungkan sebagai agen...
      </div>
    );
  }

  if (status === "error" || status === "closed") {
    return (
      <div className="shrink-0 flex items-center justify-between gap-2 bg-red-50 border-b border-red-100 px-4 py-2 text-xs font-medium text-red-700">
        <div className="flex items-center gap-2 min-w-0">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{error ?? "Koneksi terputus."}</span>
        </div>
        <button
          type="button"
          onClick={onReconnect}
          className="inline-flex items-center gap-1 font-semibold text-red-700 hover:text-red-900"
        >
          <RefreshCw className="w-3 h-3" />
          Ulangi
        </button>
      </div>
    );
  }

  return (
    <div className="shrink-0 flex items-center gap-2 bg-emerald-50 border-b border-emerald-100 px-4 py-2 text-xs font-medium text-emerald-700">
      <Wifi className="w-3.5 h-3.5" />
      Terhubung sebagai agen
    </div>
  );
}