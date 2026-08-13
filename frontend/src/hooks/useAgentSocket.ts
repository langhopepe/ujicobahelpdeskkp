import { useCallback, useEffect, useRef, useState } from "react";

import type { AgentTicket, AgentUser } from "../lib/api";
import { WS_BASE_URL, type ChatMessage } from "./useTicketSocket";

export type AgentSocketStatus = "connecting" | "connected" | "error" | "closed";

export interface ActiveChat {
  ticketId: string;
  status: "OPEN" | "CLOSED";
  takenOver: boolean;
  readOnly: boolean;
}

interface AgentServerEvent {
  type: string;
  role?: string;
  ticketId?: string;
  status?: string;
  takenOver?: boolean;
  readOnly?: boolean;
  message?: ChatMessage;
  messages?: ChatMessage[];
  messageText?: string;
  ticket?: AgentTicket;
  agent?: AgentUser;
}

interface AgentSocketOptions {
  onTicketNew?: (ticket: AgentTicket) => void;
  onTicketEscalated?: (ticketId: string) => void;
  onTicketClosed?: (ticketId: string) => void;
}

/**
 * Agent dashboard socket (ws://<host>/?role=agent&token=<JWT>).
 *
 * Handles the agent's own lifecycle (connect, join a ticket, take over a
 * ticket, send messages) and surfaces live group broadcasts (user/ai/agent
 * messages) for the currently joined ticket.
 */
export function useAgentSocket(
  options: AgentSocketOptions = {},
  token?: string | null,
) {
  const onTicketNewRef = useRef(options.onTicketNew);
  const onTicketEscalatedRef = useRef(options.onTicketEscalated);
  const onTicketClosedRef = useRef(options.onTicketClosed);

  useEffect(() => {
    onTicketNewRef.current = options.onTicketNew;
    onTicketEscalatedRef.current = options.onTicketEscalated;
    onTicketClosedRef.current = options.onTicketClosed;
  }, [options.onTicketNew, options.onTicketEscalated, options.onTicketClosed]);

  const [status, setStatus] = useState<AgentSocketStatus>("connecting");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [profile, setProfile] = useState<AgentUser | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [active, setActive] = useState<ActiveChat | null>(null);
  const [session, setSession] = useState(0);

  const socketRef = useRef<WebSocket | null>(null);

  const appendUnique = useCallback((incoming: ChatMessage[]) => {
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const fresh = incoming.filter((m) => m.id && !seen.has(m.id));
      return fresh.length ? [...prev, ...fresh] : prev;
    });
  }, []);

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setErrorMessage("Sesi agent tidak valid. Silakan login kembali.");
      return;
    }

    setStatus("connecting");
    setErrorMessage(null);

    const ws = new WebSocket(
      `${WS_BASE_URL}/?role=agent&token=${encodeURIComponent(token)}`,
    );
    socketRef.current = ws;

    ws.onmessage = (event) => {
      let data: AgentServerEvent;
      try {
        data = JSON.parse(event.data as string) as AgentServerEvent;
      } catch {
        return;
      }

      switch (data.type) {
        case "connected":
          setStatus("connected");
          setErrorMessage(null);
          if (data.agent) setProfile(data.agent);
          break;
        case "joined":
          setActive({
            ticketId: data.ticketId ?? "",
            status: data.status === "CLOSED" ? "CLOSED" : "OPEN",
            takenOver: Boolean(data.takenOver),
            readOnly: Boolean(data.readOnly),
          });
          break;
        case "history":
          setMessages(data.messages ?? []);
          break;
        case "user":
        case "ai":
        case "agent":
          if (data.message) appendUnique([data.message]);
          break;
        case "agent:takenOver":
          setActive((prev) => (prev ? { ...prev, takenOver: true } : prev));
          break;
        case "ticket:new":
          if (data.ticket) onTicketNewRef.current?.(data.ticket);
          break;
        case "ticket:escalated":
          if (data.ticketId) onTicketEscalatedRef.current?.(data.ticketId);
          break;
        case "ticket:closed":
          if (data.ticketId) onTicketClosedRef.current?.(data.ticketId);
          break;
        case "error":
          setErrorMessage(data.messageText ?? "Terjadi kesalahan pada server.");
          break;
        default:
          break;
      }
    };

    ws.onerror = () => {
      setStatus("error");
      setErrorMessage("Gagal terhubung ke server. Periksa koneksi Anda.");
    };

    ws.onclose = () => {
      if (socketRef.current === ws) socketRef.current = null;
      setStatus((prev) => (prev === "error" ? "error" : "closed"));
    };

    return () => {
      if (socketRef.current === ws) socketRef.current = null;
      ws.close();
    };
  }, [token, session, appendUnique]);

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(payload));
    return true;
  }, []);

  const reconnect = useCallback(() => {
    setSession((s) => s + 1);
  }, []);

  const joinTicket = useCallback(
    (ticketId: string) => {
      setActive(null);
      setMessages([]);
      send({ type: "agent:join", ticketId });
    },
    [send],
  );

  const leaveTicket = useCallback(
    (ticketId: string) => {
      send({ type: "agent:leave", ticketId });
      setActive(null);
      setMessages([]);
    },
    [send],
  );

  const takeOver = useCallback(
    (ticketId: string) => {
      send({ type: "agent:takeOver", ticketId });
    },
    [send],
  );

  const closeTicket = useCallback(
    (ticketId: string) => {
      send({ type: "agent:close", ticketId });
    },
    [send],
  );

  const sendMessage = useCallback(
    (content: string): boolean => {
      const text = content.trim();
      if (!text) return false;
      return send({ type: "chat", ticketId: active?.ticketId, content: text });
    },
    [send, active?.ticketId],
  );

  return {
    status,
    errorMessage,
    profile,
    messages,
    active,
    joinTicket,
    leaveTicket,
    takeOver,
    closeTicket,
    sendMessage,
    reconnect,
  };
}