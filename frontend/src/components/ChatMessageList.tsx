import { Bot, Headphones, User } from "lucide-react";

import type { MessageSender } from "../lib/api";
import type { ChatMessage } from "../hooks/useTicketSocket";

export type MessageViewer = "user" | "agent";

interface Meta {
  label: string;
  icon: typeof User;
}

/**
 * Resolve sender meta per viewer:
 * - "user"  view: own messages = USER (right), others left.
 * - "agent" view: own messages = AGENT (right), others left.
 */
function resolveMeta(sender: MessageSender, viewer: MessageViewer): Meta {
  if (sender === "USER") {
    return { label: viewer === "agent" ? "User" : "Anda", icon: User };
  }
  if (sender === "AGENT") {
    return {
      label: viewer === "agent" ? "Anda" : "Agent Helpdesk",
      icon: Headphones,
    };
  }
  return { label: "Chatbot AI", icon: Bot };
}

function formatTime(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export function MessageList({
  messages,
  viewer = "user",
}: {
  messages: ChatMessage[];
  viewer?: MessageViewer;
}) {
  if (messages.length === 0) return null;

  return (
    <ul className="space-y-4">
      {messages.map((message) => (
        <MessageBubble key={message.id} message={message} viewer={viewer} />
      ))}
    </ul>
  );
}

export function MessageBubble({
  message,
  viewer = "user",
}: {
  message: ChatMessage;
  viewer?: MessageViewer;
}) {
  const isMine =
    viewer === "agent" ? message.sender === "AGENT" : message.sender === "USER";
  const meta = resolveMeta(message.sender, viewer);
  const Icon = meta.icon;

  return (
    <li className={isMine ? "flex justify-end" : "flex justify-start"}>
      <div
        className={`flex max-w-[80%] gap-2 ${isMine ? "flex-row-reverse" : ""}`}
      >
        <span
          className={`inline-flex items-center justify-center w-8 h-8 shrink-0 rounded-full text-white ${
            isMine ? "bg-sky-600" : "bg-slate-400"
          }`}
        >
          <Icon className="w-4 h-4" />
        </span>
        <div>
          <p
            className={`text-xs mb-1 ${
              isMine ? "text-right text-slate-400" : "text-slate-400"
            }`}
          >
            {meta.label} · {formatTime(message.createdAt)}
          </p>
          <p
            className={`rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap break-words ${
              isMine
                ? "rounded-br-md bg-sky-600 text-white"
                : "rounded-bl-md bg-slate-100 text-slate-800"
            }`}
          >
            {message.content}
          </p>
        </div>
      </div>
    </li>
  );
}