import { useCallback, useEffect, useRef, useState } from "react";

import type { MessageRecord } from "../lib/api";

export type ChatMessage = MessageRecord;

export type SocketStatus =
  | "connecting"
  | "connected"
  | "error"
  | "closed";

interface ServerEvent {
  type: string;
  message?: ChatMessage;
  messages?: ChatMessage[];
  messageText?: string;
  status?: string;
}

export const WS_BASE_URL: string =
  import.meta.env.VITE_WS_URL ??
  (import.meta.env.VITE_API_URL ?? "http://localhost:5000").replace(
    /^http/,
    "ws",
  );

export function useTicketSocket(token: string | undefined) {
  const [status, setStatus] = useState<SocketStatus>("connecting");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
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
      setErrorMessage("Token tiket tidak ditemukan.");
      return;
    }

    setStatus("connecting");
    setErrorMessage(null);
    setClosed(false);

    const ws = new WebSocket(
      `${WS_BASE_URL}/?token=${encodeURIComponent(token)}`,
    );
    socketRef.current = ws;

    ws.onmessage = (event) => {
      let data: ServerEvent;
      try {
        data = JSON.parse(event.data as string) as ServerEvent;
      } catch {
        return;
      }

      switch (data.type) {
        case "connected":
          setStatus("connected");
          setErrorMessage(null);
          if (data.status === "CLOSED") setClosed(true);
          break;
        case "history":
          setMessages(data.messages ?? []);
          break;
        case "user":
        case "ai":
        case "agent":
          if (data.message) appendUnique([data.message]);
          break;
        case "ticket:closed":
          setClosed(true);
          break;
        case "error":
          setErrorMessage(data.messageText ?? "Terjadi kesalahan pada server.");
          setStatus((prev) => (prev === "connected" ? prev : "error"));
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
      setStatus((prev) => (prev === "error" ? prev : "closed"));
    };

    return () => {
      if (socketRef.current === ws) socketRef.current = null;
      ws.close();
    };
  }, [token, session, appendUnique]);

  const reconnect = useCallback(() => {
    setSession((s) => s + 1);
  }, []);

  const sendMessage = useCallback((content: string): boolean => {
    const text = content.trim();
    if (!text) return false;

    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;

    ws.send(JSON.stringify({ type: "chat", content: text }));
    return true;
  }, []);

  return { status, messages, errorMessage, closed, sendMessage, reconnect };
}