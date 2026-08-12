import axios from "axios";

export const API_URL: string =
  import.meta.env.VITE_API_URL ?? "http://localhost:5000";

export interface PengaduanPayload {
  email: string;
  identity_number: string;
  issue_description: string;
}

export interface TicketInfo {
  id: string;
  token: string;
  status: "OPEN" | "CLOSED";
  link: string;
}

export interface SubmitPengaduanResponse {
  message: string;
  ticket: TicketInfo;
  email: { sent: boolean; reason?: string };
}

export interface ApiError {
  error?: string;
}

export type MessageSender = "USER" | "AGENT" | "AI";

export type TicketState = "ai" | "esc" | "taken";

export interface MessageRecord {
  id: string;
  sender: MessageSender;
  content: string;
  createdAt: string;
}

export interface TicketDetail {
  id: string;
  token: string;
  status: "OPEN" | "CLOSED";
  issueDescription: string;
  createdAt: string;
  registeredUser: { id: string; name: string };
  messages: MessageRecord[];
  state?: TicketState;
}

export interface AgentTicket {
  id: string;
  token: string;
  status: "OPEN" | "CLOSED";
  issueDescription: string;
  createdAt: string;
  _count: { messages: number };
  registeredUser: { id: string; name: string; email: string };
  state?: TicketState;
}

export const api = axios.create({
  baseURL: API_URL,
  headers: { "Content-Type": "application/json" },
});

export async function submitPengaduan(
  payload: PengaduanPayload,
): Promise<SubmitPengaduanResponse> {
  const { data } = await api.post<SubmitPengaduanResponse>(
    "/api/pengaduan",
    payload,
  );
  return data;
}

export async function getTicket(token: string): Promise<TicketDetail> {
  const { data } = await api.get<{ ticket: TicketDetail }>(
    `/api/tickets/${token}`,
  );
  return data.ticket;
}

export async function getOpenTickets(): Promise<AgentTicket[]> {
  const { data } = await api.get<{ tickets: AgentTicket[] }>("/api/tickets", {
    params: { status: "OPEN" },
  });
  return data.tickets;
}

export interface AdminSummary {
  counts: {
    total: number;
    open: number;
    closed: number;
    users: number;
    messages: number;
    byState: { ai: number; esc: number; taken: number };
  };
  last7Days: { date: string; created: number; closed: number }[];
  recentTickets: {
    id: string;
    token: string;
    status: "OPEN" | "CLOSED";
    state: TicketState;
    handledBy: string | null;
    issueDescription: string;
    createdAt: string;
    registeredUser: { name: string };
    _count: { messages: number };
  }[];
  agentSummary: { name: string; total: number; open: number; closed: number }[];
}

export async function getAdminSummary(): Promise<AdminSummary> {
  const { data } = await api.get<AdminSummary>("/api/admin/summary");
  return data;
}

export function extractApiError(error: unknown): string {
  if (axios.isAxiosError<ApiError>(error)) {
    return error.response?.data?.error ?? error.message;
  }
  return error instanceof Error ? error.message : "Terjadi kesalahan.";
}