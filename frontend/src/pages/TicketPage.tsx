import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertCircle,
  ChevronLeft,
  Inbox,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Send,
  Wifi,
  WifiOff,
} from "lucide-react";

import { getTicket, extractApiError, type TicketDetail } from "../lib/api";
import {
  useTicketSocket,
  type ChatMessage,
  type SocketStatus,
} from "../hooks/useTicketSocket";
import { MessageList } from "../components/ChatMessageList";

export default function TicketPage() {
  const { token } = useParams<{ token: string }>();

  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [ticketLoading, setTicketLoading] = useState(true);

  const { status, messages, errorMessage, sendMessage, reconnect, closed: socketClosed } =
    useTicketSocket(token);

  useEffect(() => {
    if (!token) {
      setMetaError("Token tiket tidak ditemukan.");
      setTicketLoading(false);
      return;
    }

    let active = true;
    setTicketLoading(true);
    setMetaError(null);

    getTicket(token)
      .then((data) => {
        if (active) setTicket(data);
      })
      .catch((err: unknown) => {
        if (active) setMetaError(extractApiError(err));
      })
      .finally(() => {
        if (active) setTicketLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="h-screen flex flex-col bg-slate-100">
      <Header />

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-4 flex flex-col min-h-0">
        <TicketInfoCard ticket={ticket} loading={ticketLoading} error={metaError} />

        <ChatRoom
          status={status}
          socketError={errorMessage}
          messages={messages}
          onSend={sendMessage}
          onReconnect={reconnect}
          closed={socketClosed || ticket?.status === "CLOSED"}
        />
      </main>
    </div>
  );
}

function Header() {
  return (
    <header className="bg-white border-b border-slate-200 shrink-0">
      <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-sky-600 text-white">
            <Inbox className="w-5 h-5" />
          </span>
          <div>
            <p className="font-bold text-slate-900 leading-tight">Helpdesk</p>
            <p className="text-xs text-slate-400 leading-tight">
              Live Chat Tiket
            </p>
          </div>
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          <ChevronLeft className="w-4 h-4" />
          Beranda
        </Link>
      </div>
    </header>
  );
}

function TicketInfoCard({
  ticket,
  loading,
  error,
}: {
  ticket: TicketDetail | null;
  loading: boolean;
  error: string | null;
}) {
  if (loading) {
    return (
      <div className="mb-4 flex items-center gap-2 rounded-xl bg-white border border-slate-200 px-4 py-3 text-sm text-slate-500 shrink-0">
        <Loader2 className="w-4 h-4 animate-spin" />
        Memuat informasi tiket...
      </div>
    );
  }

  if (error || !ticket) {
    return (
      <div className="mb-4 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 shrink-0">
        <AlertCircle className="w-4 h-4 shrink-0" />
        {error ?? "Tiket tidak ditemukan."}
      </div>
    );
  }

  const isOpen = ticket.status === "OPEN";

  return (
    <section className="mb-4 rounded-xl bg-white border border-slate-200 px-4 py-3 shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-bold text-slate-900">
            Tiket #{ticket.token.slice(0, 8)}
          </span>
          <span className="text-slate-400">
            • {ticket.registeredUser.name}
          </span>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            isOpen
              ? "bg-emerald-100 text-emerald-700"
              : "bg-slate-200 text-slate-600"
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${isOpen ? "bg-emerald-500" : "bg-slate-500"}`}
          />
          {isOpen ? "DIBUKA" : "DITUTUP"}
        </span>
      </div>
      <p className="mt-2 text-sm text-slate-600 whitespace-pre-wrap line-clamp-2">
        {ticket.issueDescription}
      </p>
    </section>
  );
}

function ChatRoom({
  status,
  socketError,
  messages,
  onSend,
  onReconnect,
  closed,
}: {
  status: SocketStatus;
  socketError: string | null;
  messages: ChatMessage[];
  onSend: (content: string) => boolean;
  onReconnect: () => void;
  closed: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, status]);

  const canSend = status === "connected" && !closed;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSend) return;
    if (onSend(draft)) setDraft("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (canSend) {
        const form = event.currentTarget.form;
        form?.requestSubmit();
      }
    }
  };

  return (
    <section className="flex-1 flex flex-col min-h-0 rounded-xl bg-white border border-slate-200 overflow-hidden">
      {closed && (
        <div className="shrink-0 flex items-center gap-2 bg-slate-100 px-4 py-2 text-xs font-medium text-slate-500">
          <MessageSquareText className="w-4 h-4" />
          Tiket telah ditutup — tidak dapat mengirim pesan baru.
        </div>
      )}

      <ConnectionBanner status={status} error={socketError} onReconnect={onReconnect} />

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 gap-2">
            <MessageSquareText className="w-10 h-10" />
            <p className="text-sm">
              Belum ada percakapan.
              <br />
              Tulis pesan Anda untuk memulai obrolan dengan chatbot AI.
            </p>
          </div>
        ) : (
          <MessageList messages={messages} viewer="user" />
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-slate-200 p-3 flex items-end gap-2"
      >
        <textarea
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={closed ? "Tiket ditutup" : "Ketik pesan..."}
          disabled={!canSend}
          className="flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30 disabled:bg-slate-100 disabled:text-slate-400"
        />
        <button
          type="submit"
          disabled={!canSend || !draft.trim()}
          className="inline-flex items-center justify-center rounded-xl bg-sky-600 px-4 py-2.5 text-white shadow-md shadow-sky-600/25 transition hover:bg-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label="Kirim pesan"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </section>
  );
}

function ConnectionBanner({
  status,
  error,
  onReconnect,
}: {
  status: SocketStatus;
  error: string | null;
  onReconnect: () => void;
}) {
  if (status === "connecting") {
    return (
      <div className="shrink-0 flex items-center gap-2 bg-sky-50 border-b border-sky-100 px-4 py-2 text-xs font-medium text-sky-700">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Menghubungkan ke server...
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
      Terhubung — balasan AI muncul secara real-time
    </div>
  );
}