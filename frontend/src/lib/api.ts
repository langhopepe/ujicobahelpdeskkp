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
  agent?: { id: string; name: string; email: string } | null;
  agentId?: string | null;
  state?: TicketState;
}

export interface AgentUser {
  id: string;
  email: string;
  name: string;
  role: "AGENT" | "ADMIN";
  active: boolean;
}

export interface AgentLoginResponse {
  token: string;
  agent: AgentUser;
}

export const api = axios.create({
  baseURL: API_URL,
  headers: { "Content-Type": "application/json" },
});

// Attach the agent token to API requests when present.
api.interceptors.request.use((config) => {
  const token = getAgentToken();
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const AGENT_TOKEN_KEY = "helpdesk_agent_token";
const AGENT_USER_KEY = "helpdesk_agent_user";

export function getAgentToken(): string | null {
  return localStorage.getItem(AGENT_TOKEN_KEY);
}

export function getStoredAgentUser(): AgentUser | null {
  try {
    const raw = localStorage.getItem(AGENT_USER_KEY);
    return raw ? (JSON.parse(raw) as AgentUser) : null;
  } catch {
    return null;
  }
}

export function setAgentSession(agent: AgentUser, token: string) {
  localStorage.setItem(AGENT_TOKEN_KEY, token);
  localStorage.setItem(AGENT_USER_KEY, JSON.stringify(agent));
}

export function clearAgentSession() {
  localStorage.removeItem(AGENT_TOKEN_KEY);
  localStorage.removeItem(AGENT_USER_KEY);
}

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

export async function getTickets(status?: "OPEN" | "CLOSED"): Promise<AgentTicket[]> {
  const { data } = await api.get<{ tickets: AgentTicket[] }>("/api/tickets", {
    params: status ? { status } : {},
  });
  return data.tickets;
}

// ---------------------------------------------------------------------------
// Agent authentication
// ---------------------------------------------------------------------------

export async function loginAgent(
  email: string,
  password: string,
): Promise<AgentLoginResponse> {
  const { data } = await api.post<AgentLoginResponse>("/api/agent/login", {
    email,
    password,
  });
  return data;
}

export async function getCurrentAgent(): Promise<AgentUser> {
  const { data } = await api.get<{ agent: AgentUser }>("/api/agent/me");
  return data.agent;
}

// ---------------------------------------------------------------------------
// Admin: agent management
// ---------------------------------------------------------------------------

export interface AgentAdminRecord {
  id: string;
  email: string;
  name: string;
  role: "AGENT" | "ADMIN";
  active: boolean;
  createdAt: string;
}

export async function getAgents(): Promise<AgentAdminRecord[]> {
  const { data } = await api.get<{ agents: AgentAdminRecord[] }>(
    "/api/admin/agents",
  );
  return data.agents;
}

export async function createAgent(payload: {
  email: string;
  name: string;
  password: string;
  role: "AGENT" | "ADMIN";
}): Promise<AgentAdminRecord> {
  const { data } = await api.post<{ agent: AgentAdminRecord }>(
    "/api/admin/agents",
    payload,
  );
  return data.agent;
}

export async function updateAgent(
  id: string,
  payload: {
    name?: string;
    role?: "AGENT" | "ADMIN";
    active?: boolean;
    password?: string;
  },
): Promise<AgentAdminRecord> {
  const { data } = await api.patch<{ agent: AgentAdminRecord }>(
    `/api/admin/agents/${id}`,
    payload,
  );
  return data.agent;
}

export async function deleteAgent(id: string): Promise<void> {
  await api.delete(`/api/admin/agents/${id}`);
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