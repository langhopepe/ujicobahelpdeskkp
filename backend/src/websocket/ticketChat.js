/**
 * WebSocket handler for the ticket chat (users) and the agent dashboard.
 *
 * Connections
 * -----------
 * User  : ws://<host>/?token=<TICKET_TOKEN>
 * Agent : ws://<host>/?role=agent&token=<AGENT_JWT>
 *
 * Ticket lifecycle state (per ticketId)
 * -------------------------------------
 * "ai"   – handled by Gemini (default). An agent can NOT join the chat yet.
 * "esc"  – escalated to an agent (they were notified). Join is allowed;
 *          Gemini keeps answering until the agent replies or takes over.
 * "taken"– an agent has taken over / answered; Gemini is disabled.
 *
 * AI confirmation loop (feature)
 * ------------------------------
 * After every non-retry AI answer the bot appends a "ya/tidak" confirmation.
 * - "ya"   -> the system closes the ticket automatically.
 * - "tidak"-> the AI retries once with a different approach; a second "tidak"
 *             escalates the ticket to a human agent.
 * A normal (non ya/tidak) reply is treated as a brand-new question.
 *
 * Escalation (user asks to be handed to a human, or the AI keeps failing):
 * - Keyword detection on the user message -> notify all agents immediately.
 * - After ESCALATION_MAX_FAILURES consecutive AI failures -> auto escalate.
 * - Escalated tickets appear in the agent dashboard as actionable tasks.
 *
 * User flow
 * ---------
 * - The ticket token from the query string is validated against the Ticket
 *   table. Invalid connections are closed (1008).
 * - Connections are grouped by ticketId in a Map<ticketId, Set<WebSocket>>.
 * - An incoming `chat` message (sender: USER) is saved, broadcast, then
 *   forwarded to Gemini (unless the ticket is "taken"). The AI reply is
 *   saved and broadcast.
 *
 * Agent flow
 * ----------
 * - Connects with `?role=agent&token=<JWT>`; the token is validated against
 *   the Agent table and must belong to an active agent.
 * - All open tickets are listed, but an agent can only OPEN the chat of an
 *   escalated ticket — or a CLOSED ticket (read-only history review).
 * - `agent:join`     -> subscribe to an escalated/closed ticket's group.
 * - `agent:takeOver` -> set state "taken", notify the ticket group.
 * - `chat`           -> save a message (sender: AGENT), set state "taken",
 *                       broadcast it to the ticket group (user receives directly).
 * - `agent:close`    -> close the ticket (status CLOSED) + notify everyone.
 *
 * Wire protocol (JSON)
 * --------------------
 * Client -> Server:
 *   { type: "chat", content } | { type: "chat", ticketId, content } (agent)
 *   { type: "agent:join", ticketId } | { type: "agent:leave", ticketId }
 *   { type: "agent:takeOver", ticketId } | { type: "agent:close", ticketId }
 *
 * Server -> Client:
 *   { type: "connected", ticketId, status, takenOver } | { type: "connected", role: "agent", agent }
 *   { type: "history", messages } | { type: "joined", ticketId, status, state, takenOver, readOnly }
 *   { type: "user"|"ai"|"agent", message }
 *   { type: "agent:takenOver", ticketId }
 *   { type: "ticket:new", ticket }        (broadcast to all agent sockets)
 *   { type: "ticket:escalated", ticketId } (broadcast to all agent sockets)
 *   { type: "ticket:closed", ticketId }    (broadcast to group + all agents)
 *   { type: "error", message }
 */

const prisma = require("../config/database");
const geminiService = require("../services/gemini.service");
const knowledgeBaseService = require("../services/knowledgeBase.service");
const { verifyToken } = require("../services/auth.service");

// Map<ticketId, Set<WebSocket>>
const ticketGroups = new Map();

// Connected agent sockets (the dashboard).
const agentSockets = new Set();

// Ticket handling state (see header). Values are TICKET_STATE.*.
const ticketState = new Map();

// Consecutive Gemini failures per ticket (used for auto-escalation).
const aiFailStreak = new Map();

// Tickets where the AI just answered and is awaiting a "ya/tidak" verdict.
const pendingConfirms = new Map();

// Consecutive "belum terbantu" verdicts per ticket (AI retry counter).
const unsatisfiedStreak = new Map();

const TICKET_STATE = { AI: "ai", ESCALATED: "esc", TAKEN: "taken" };

// Auto-escalate a ticket after this many consecutive AI failures without a
// successful reply.
const ESCALATION_MAX_FAILURES = 2;

// Escalate after the user says the answer is not helpful this many times.
const AI_MAX_UNSATISFIED = 2;

// Words/phrases that request live human help.
const ESCALATION_KEYWORDS = [
  "alihkan ke agen",
  "alihkan ke admin",
  "alihkan ke petugas",
  "alihkan",
  "teruskan ke agen",
  "teruskan ke admin",
  "teruskan ke petugas",
  "teruskan ke",
  "bicara dengan agen",
  "bicara dengan admin",
  "bicara dengan petugas",
  "bicara ke agen",
  "bicara ke admin",
  "bicara ke petugas",
  "panggil agen",
  "panggil admin",
  "panggil petugas",
  "hubungkan ke agen",
  "sambungkan ke agen",
  "disambungkan ke agen",
  "minta agen",
  "minta admin",
  "minta petugas",
  "bantuan agen",
  "bantuan manusia",
  "bantuan orang",
  "mau bicara dengan orang",
  "mau bicara dengan manusia",
  "customer service",
  "live chat",
  "agen",
  "admin",
  "petugas",
  "manusia",
  "human",
  "agent",
  "tidak membantu",
  "kurang membantu",
];

const AI_FALLBACK_TEXT =
  "Mohon maaf, layanan asisten otomatis sedang tidak tersedia. " +
  "Pesan Anda telah tercatat, tim helpdesk akan segera menindaklanjuti.";

const ESCALATION_NOTICE =
  "Baik, saya akan mengalihkan percakapan Anda ke agen helpdesk. Mohon tunggu sebentar, ya.";

const FAILURE_ESCALATION_NOTICE =
  "Layanan asisten otomatis sedang bermasalah. " +
  "Percakapan Anda akan dialihkan ke agen helpdesk.";

const UNSATISFIED_ESCALATION_NOTICE =
  "Baik, saya memahami jika jawaban otomatis masih belum membantu. " +
  "Saya akan mengalihkan percakapan Anda ke agen helpdesk agar dapat " +
  "ditangani lebih lanjut. Mohon tunggu sebentar, ya.";

const CONFIRM_SUFFIX =
  "\n\nApakah jawaban ini membantu menyelesaikan masalah Anda? " +
  "Balas \"ya\" jika sudah selesai, atau \"tidak\" jika masih membutuhkan bantuan.";

const CLOSE_CONFIRM_TEXT =
  "Senang bisa membantu. Tiket Anda telah kami tutup karena masalah dianggap " +
  "selesai. Jika ada kendala lain, silakan hubungi kami kembali. Terima kasih.";

function getTicketState(ticketId) {
  return ticketState.get(ticketId) || TICKET_STATE.AI;
}

function hasEscalationIntent(content) {
  const lower = content.toLowerCase();
  return ESCALATION_KEYWORDS.some((keyword) => lower.includes(keyword));
}

/**
 * Classify a user's verdict to the AI's "apakah jawaban membantu?" question.
 * @returns {"yes"|"no"|"unknown"}
 */
function parseSatisfaction(content) {
  const lower = String(content || "").toLowerCase().trim();
  const short = lower.length <= 60;

  const yesWords = [
    "ya", "iya", "iyaa", "sudah", "udah", "beres", "selesai", "teratasi",
    "terjawab", "bisa", "oke", "ok", "okey", "terbantu", "tutup",
    "tutup saja", "boleh", "alhamdulillah", "berhasil", "mantap",
    "terima kasih", "makasih", "makasi", "thanks", "thank", "ty", "lancar",
  ];
  const noWords = [
    "tidak", "nggak", "gak", "belum", "ga", "gg", "ndak", "kagak", "gabe",
    "tidak membantu", "kurang membantu", "belum membantu", "tidak berhasil",
    "gagal", "masih belum", "tdk", "ngga", "belum bisa", "tidak bisa",
  ];

  if (yesWords.some((w) => lower.includes(w))) return "yes";
  // A bare "tidak / belum" answer is meaningful only for short replies; long
  // messages are almost certainly a brand-new problem description.
  if (short && noWords.some((w) => lower.includes(w))) return "no";
  return "unknown";
}

/** Remove all in-memory meta for a ticket (used on close / takeover / regime change). */
function clearTicketMeta(ticketId) {
  aiFailStreak.delete(ticketId);
  pendingConfirms.delete(ticketId);
  unsatisfiedStreak.delete(ticketId);
}

function parseQuery(requestUrl) {
  try {
    const url = new URL(requestUrl || "/", "http://localhost");
    return {
      token: url.searchParams.get("token"),
      role: url.searchParams.get("role"),
      name: url.searchParams.get("name"),
    };
  } catch {
    return { token: null, role: null, name: null };
  }
}

function sendJson(socket, payload) {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcastToGroup(ticketId, payload) {
  const group = ticketGroups.get(ticketId);
  if (!group) return;
  for (const socket of group) {
    sendJson(socket, payload);
  }
}

/** Broadcast a payload to all connected agent sockets. */
function broadcastToAgents(payload) {
  for (const socket of agentSockets) {
    sendJson(socket, payload);
  }
}

function addToGroup(ticketId, socket) {
  if (!ticketGroups.has(ticketId)) {
    ticketGroups.set(ticketId, new Set());
  }
  ticketGroups.get(ticketId).add(socket);
}

function removeFromGroup(ticketId, socket) {
  const group = ticketGroups.get(ticketId);
  if (!group) return;
  group.delete(socket);
  if (group.size === 0) {
    ticketGroups.delete(ticketId);
  }
}

async function fetchHistory(ticketId) {
  return prisma.message.findMany({
    where: { ticketId },
    orderBy: { createdAt: "asc" },
    select: { id: true, sender: true, content: true, createdAt: true },
  });
}

// ---------------------------------------------------------------------------
// Escalation
// ---------------------------------------------------------------------------

/**
 * Mark a ticket as escalated and notify every connected agent. The AI keeps
 * serving the user until an agent actually takes over / replies.
 */
async function escalateTicket(ticketId, noticeContent) {
  if (getTicketState(ticketId) === TICKET_STATE.TAKEN) return;

  ticketState.set(ticketId, TICKET_STATE.ESCALATED);
  clearTicketMeta(ticketId);

  const notice = await prisma.message.create({
    data: { ticketId, sender: "AI", content: noticeContent },
    select: { id: true, sender: true, content: true, createdAt: true },
  });

  broadcastToGroup(ticketId, { type: "ai", message: notice });
  broadcastToAgents({ type: "ticket:escalated", ticketId });

  console.log(
    `[ws] Tiket ${ticketId} DIESKALASI ke agen (diberitahukan ke ${agentSockets.size} agent)`,
  );
}

/**
 * Close a ticket automatically (system/AI-driven, e.g. user confirmed their
 * problem is solved). Notifies the ticket group + all agent dashboards.
 */
async function closeTicketSystem(ticketId) {
  const ticket = await prisma.ticket
    .findUnique({ where: { id: ticketId } })
    .catch(() => null);

  if (!ticket || ticket.status === "CLOSED") return;

  await prisma.ticket.update({
    where: { id: ticketId },
    data: { status: "CLOSED" },
  });

  ticketState.delete(ticketId);
  clearTicketMeta(ticketId);

  const notice = await prisma.message.create({
    data: { ticketId, sender: "AI", content: CLOSE_CONFIRM_TEXT },
    select: { id: true, sender: true, content: true, createdAt: true },
  });

  console.log(`[ws] Tiket ${ticketId} DITUTUP otomatis oleh sistem (AI)`);

  broadcastToGroup(ticketId, { type: "ai", message: notice });
  broadcastToGroup(ticketId, { type: "ticket:closed", ticketId });
  broadcastToAgents({ type: "ticket:closed", ticketId });
}

// ---------------------------------------------------------------------------
// User flow
// ---------------------------------------------------------------------------

async function handleUserMessage(socket, ticket, content) {
  if (ticket.status === "CLOSED") {
    sendJson(socket, {
      type: "error",
      message: "Tiket ini sudah ditutup dan tidak dapat menerima pesan baru.",
    });
    return;
  }

  const userMessage = await prisma.message.create({
    data: { ticketId: ticket.id, sender: "USER", content },
    select: { id: true, sender: true, content: true, createdAt: true },
  });

  broadcastToGroup(ticket.id, { type: "user", message: userMessage });

  // When an agent has taken over, the user's message goes straight to the
  // agent — Gemini is NOT invoked.
  if (getTicketState(ticket.id) === TICKET_STATE.TAKEN) {
    return;
  }

  // Explicit request to be handed to a human -> notify agents immediately.
  if (
    getTicketState(ticket.id) === TICKET_STATE.AI &&
    hasEscalationIntent(content)
  ) {
    await escalateTicket(ticket.id, ESCALATION_NOTICE);
    return;
  }

  // --- AI confirmation loop ------------------------------------------------
  // After the AI asked "apakah jawaban membantu?", the user's next short
  // message is treated as a satisfaction verdict (ya/tidak).
  if (pendingConfirms.has(ticket.id)) {
    const verdict = parseSatisfaction(content);

    if (verdict === "yes") {
      await closeTicketSystem(ticket.id);
      return;
    }

    if (verdict === "no") {
      pendingConfirms.delete(ticket.id);
      const streak = (unsatisfiedStreak.get(ticket.id) || 0) + 1;
      unsatisfiedStreak.set(ticket.id, streak);

      if (streak >= AI_MAX_UNSATISFIED) {
        unsatisfiedStreak.delete(ticket.id);
        await escalateTicket(ticket.id, UNSATISFIED_ESCALATION_NOTICE);
        return;
      }

      // Retry: ask Gemini to give a completely different, more helpful answer.
      await replyWithAi(ticket.id, content, true);
      return;
    }
    // verdict === "unknown" -> a brand-new question; fall through to the
    // normal AI answering flow below.
  }

  // Otherwise: ask Gemini with the conversation history so far.
  await replyWithAi(ticket.id, content, false);
}

/**
 * Ask Gemini for a reply using the full history of a ticket (omitting the
 * triggering user message itself is not needed: history is everything stored
 * so far, which already includes the user's message).
 *
 * @param {string} ticketId
 * @param {string} userMessageContent the triggering user message
 * @param {boolean} retry whether Gemini should try a new approach
 */
async function replyWithAi(ticketId, userMessageContent, retry) {
  const history = await prisma.message.findMany({
    where: { ticketId },
    orderBy: { createdAt: "asc" },
    select: { sender: true, content: true },
  });

  const kbMatches = await knowledgeBaseService.searchKnowledgeBase(userMessageContent);

  const aiResult = await geminiService.getAiReply(history, userMessageContent, {
    kbMatches,
    retry,
  });

  if (aiResult.ok) {
    aiFailStreak.delete(ticketId);

    let finalContent = aiResult.reply;
    // Every AI answer re-arms the satisfaction question while the ticket is
    // still AI-handled, so a "tidak" verdict can trigger a retry and, after
    // AI_MAX_UNSATISFIED tries, an escalation to a human agent.
    if (getTicketState(ticketId) === TICKET_STATE.AI) {
      finalContent += CONFIRM_SUFFIX;
      pendingConfirms.set(ticketId, true);
    }

    const aiMessage = await prisma.message.create({
      data: { ticketId, sender: "AI", content: finalContent },
      select: { id: true, sender: true, content: true, createdAt: true },
    });

    broadcastToGroup(ticketId, { type: "ai", message: aiMessage });
    return;
  }

  // AI failed: record the streak and save the fallback reply so the user
  // knows the message was received.
  const streak = (aiFailStreak.get(ticketId) || 0) + 1;
  aiFailStreak.set(ticketId, streak);
  pendingConfirms.delete(ticketId);

  const fallbackMessage = await prisma.message.create({
    data: { ticketId, sender: "AI", content: AI_FALLBACK_TEXT },
    select: { id: true, sender: true, content: true, createdAt: true },
  });

  broadcastToGroup(ticketId, { type: "ai", message: fallbackMessage });

  // Too many consecutive failures -> hand the ticket to an agent.
  if (
    getTicketState(ticketId) === TICKET_STATE.AI &&
    streak >= ESCALATION_MAX_FAILURES
  ) {
    await escalateTicket(ticketId, FAILURE_ESCALATION_NOTICE);
  }
}

function handleUserConnection(socket, req) {
  const { token } = parseQuery(req.url);

  // Buffer early chat messages until the ticket lookup resolves, so a user
  // message sent immediately after connecting is never lost.
  const pendingMessages = [];
  let ticketReady = false;
  let resolvedTicket = null;

  const dispatchUserMessage = (ticket, content) => {
    handleUserMessage(socket, ticket, content).catch((err) => {
      console.error("[ws] Gagal memproses pesan:", err);
      sendJson(socket, { type: "error", message: "Terjadi kesalahan internal." });
    });
  };

  // Register listeners synchronously (before the DB lookup) so early messages
  // are captured instead of dropped.
  socket.on("message", (raw) => {
    const parsed = parseMessage(raw, socket);
    if (!parsed) return;
    if (parsed.type !== "chat") return;

    const content = normalizeContent(parsed.content);
    if (!content) return;

    if (!ticketReady) {
      pendingMessages.push(content);
      return;
    }
    dispatchUserMessage(resolvedTicket, content);
  });

  socket.on("close", () => {
    if (resolvedTicket) {
      removeFromGroup(resolvedTicket.id, socket);
      console.log(`[ws] User terputus dari tiket ${resolvedTicket.token}`);
    }
  });

  socket.on("error", (err) => {
    console.error("[ws] Socket error:", err.message);
  });

  prisma.ticket
    .findUnique({ where: { token } })
    .then(async (ticket) => {
      if (!ticket) {
        sendJson(socket, { type: "error", message: "Token tiket tidak valid." });
        socket.close(1008, "Invalid ticket token");
        return;
      }

      addToGroup(ticket.id, socket);
      socket.ticketId = ticket.id;

      console.log(
        `[ws] User terhubung ke tiket ${ticket.token} (${ticketGroups.get(ticket.id).size} koneksi)`,
      );

      resolvedTicket = ticket;
      ticketReady = true;

      // Flush any messages that arrived while the lookup was still running.
      for (const content of pendingMessages.splice(0)) {
        dispatchUserMessage(ticket, content);
      }

      sendJson(socket, {
        type: "connected",
        ticketId: ticket.id,
        status: ticket.status,
        takenOver: getTicketState(ticket.id) === TICKET_STATE.TAKEN,
      });

      sendJson(socket, { type: "history", messages: await fetchHistory(ticket.id) });
    })
    .catch((err) => {
      console.error("[ws] Gagal memvalidasi token:", err);
      socket.close(1011, "Internal error");
    });
}

// ---------------------------------------------------------------------------
// Agent flow
// ---------------------------------------------------------------------------

function parseMessage(raw, socket) {
  try {
    return JSON.parse(raw.toString());
  } catch {
    sendJson(socket, { type: "error", message: "Format pesan tidak valid." });
    return null;
  }
}

function normalizeContent(value) {
  return typeof value === "string" ? value.trim() : "";
}

/** Subscribe an agent socket to a ticket group + send current state + history. */
async function joinAgentTicket(socket, ticketId) {
  const ticket = await prisma.ticket
    .findUnique({ where: { id: ticketId } })
    .catch(() => null);

  if (!ticket) {
    sendJson(socket, { type: "error", message: "Tiket tidak ditemukan." });
    return;
  }

  const readOnly = ticket.status === "CLOSED";

  // An agent may open a live chat only after the ticket has been escalated
  // (i.e. after a task notification was sent to the agents). Closed tickets
  // can always be opened for history review (read-only).
  if (!readOnly && getTicketState(ticketId) === TICKET_STATE.AI) {
    sendJson(socket, {
      type: "error",
      message:
        "Tiket ini belum dialokasikan ke agen. Anda akan diberi tahu saat user meminta alih ke agen.",
    });
    return;
  }

  removeAgentFromAllGroups(socket);
  addToGroup(ticketId, socket);
  socket.ticketId = ticketId;

  console.log(`[ws:agent] Agent membuka tiket ${ticket.token}${readOnly ? " (riwayat)" : ""}`);

  sendJson(socket, {
    type: "joined",
    ticketId,
    status: ticket.status,
    state: getTicketState(ticketId),
    takenOver: getTicketState(ticketId) === TICKET_STATE.TAKEN,
    readOnly,
  });

  sendJson(socket, { type: "history", messages: await fetchHistory(ticketId) });
}

function removeAgentFromAllGroups(socket) {
  for (const [ticketId, group] of ticketGroups) {
    if (group.has(socket)) {
      group.delete(socket);
      if (group.size === 0) ticketGroups.delete(ticketId);
    }
  }
}

async function takeOverTicket(socket, ticketId) {
  const ticket = await prisma.ticket
    .findUnique({ where: { id: ticketId } })
    .catch(() => null);

  if (!ticket) {
    sendJson(socket, { type: "error", message: "Tiket tidak ditemukan." });
    return;
  }

  ticketState.set(ticketId, TICKET_STATE.TAKEN);
  clearTicketMeta(ticketId);

  // Record who took over so the admin summary can report per agent.
  await prisma.ticket.update({
    where: { id: ticketId },
    data: {
      handledBy: socket.agentName || "Agent",
      agentId: socket.agentId ?? null,
    },
  });

  // Persist a takeover notice so the history stays coherent.
  const notice = await prisma.message.create({
    data: {
      ticketId,
      sender: "AGENT",
      content: "Agen telah mengambil alih percakapan ini. Asisten AI dinonaktifkan.",
    },
    select: { id: true, sender: true, content: true, createdAt: true },
  });

  console.log(`[ws:agent] Agen TAKES OVER tiket ${ticket.token}`);

  sendJson(socket, { type: "agent:takenOver", ticketId });
  broadcastToGroup(ticketId, { type: "agent", message: notice });
  broadcastToGroup(ticketId, { type: "agent:takenOver", ticketId });
}

/** Close a ticket (agent action). Notifies the user + all dashboards. */
async function closeTicket(socket, ticketId) {
  const ticket = await prisma.ticket
    .findUnique({ where: { id: ticketId } })
    .catch(() => null);

  if (!ticket) {
    sendJson(socket, { type: "error", message: "Tiket tidak ditemukan." });
    return;
  }

  if (ticket.status === "CLOSED") {
    sendJson(socket, {
      type: "error",
      message: "Tiket ini sudah ditutup sebelumnya.",
    });
    return;
  }

  await prisma.ticket.update({
    where: { id: ticketId },
    data: {
      status: "CLOSED",
      handledBy: socket.agentName || "Agent",
      agentId: socket.agentId ?? null,
    },
  });

  ticketState.delete(ticketId);
  clearTicketMeta(ticketId);

  const notice = await prisma.message.create({
    data: {
      ticketId,
      sender: "AGENT",
      content:
        "Tiket ini telah ditutup oleh agen. Terima kasih telah menghubungi Helpdesk.",
    },
    select: { id: true, sender: true, content: true, createdAt: true },
  });

  console.log(`[ws:agent] Agen menutup tiket ${ticket.token}`);

  broadcastToGroup(ticketId, { type: "agent", message: notice });
  broadcastToGroup(ticketId, { type: "ticket:closed", ticketId });
  broadcastToAgents({ type: "ticket:closed", ticketId });
}

async function handleAgentMessage(socket, ticketId, content) {
  const ticket = await prisma.ticket
    .findUnique({ where: { id: ticketId } })
    .catch(() => null);

  if (!ticket) {
    sendJson(socket, { type: "error", message: "Tiket tidak ditemukan." });
    return;
  }

  if (ticket.status === "CLOSED") {
    sendJson(socket, {
      type: "error",
      message: "Tiket ini sudah ditutup dan tidak dapat menerima pesan baru.",
    });
    return;
  }

  // Replying stops the AI so Gemini does not answer the user at the same time.
  if (getTicketState(ticketId) !== TICKET_STATE.TAKEN) {
    ticketState.set(ticketId, TICKET_STATE.TAKEN);
    clearTicketMeta(ticketId);
    await prisma.ticket.update({
      where: { id: ticketId },
      data: {
        handledBy: socket.agentName || "Agent",
        agentId: socket.agentId ?? null,
      },
    });
  }

  const message = await prisma.message.create({
    data: { ticketId, sender: "AGENT", content },
    select: { id: true, sender: true, content: true, createdAt: true },
  });

  // Forwarded directly to the users (and others) in the ticket group.
  broadcastToGroup(ticketId, { type: "agent", message });
}

function handleAgentConnection(socket) {
  const { token } = parseQuery(socket.req.url);

  if (!token) {
    sendJson(socket, { type: "error", message: "Token autentikasi diperlukan." });
    socket.close(1008, "Missing agent token");
    return;
  }

  const payload = verifyToken(token);
  if (!payload) {
    sendJson(socket, { type: "error", message: "Sesi tidak valid atau telah kedaluwarsa." });
    socket.close(1008, "Invalid agent token");
    return;
  }

  prisma.agent
    .findUnique({ where: { id: payload.sub } })
    .then((agent) => {
      if (!agent) {
        sendJson(socket, { type: "error", message: "Akun agent tidak ditemukan." });
        socket.close(1008, "Agent not found");
        return;
      }
      if (!agent.active) {
        sendJson(socket, { type: "error", message: "Akun agent dinonaktifkan." });
        socket.close(1008, "Agent inactive");
        return;
      }

      socket.agentId = agent.id;
      socket.agentName = agent.name;
      socket.agentRole = agent.role;

      agentSockets.add(socket);
      socket.isAgent = true;

      console.log(`[ws:agent] Agen terhubung: ${agent.name} (total: ${agentSockets.size})`);
      sendJson(socket, {
        type: "connected",
        role: "agent",
        agent: { id: agent.id, name: agent.name, email: agent.email, role: agent.role },
      });

      socket.on("message", (raw) => {
        const parsed = parseMessage(raw, socket);
        if (!parsed) return;

        switch (parsed.type) {
          case "agent:join": {
            const id = typeof parsed.ticketId === "string" ? parsed.ticketId : "";
            if (id) joinAgentTicket(socket, id).catch((err) => handleAgentError(socket, err));
            break;
          }
          case "agent:takeOver": {
            const id = typeof parsed.ticketId === "string" ? parsed.ticketId : "";
            if (id) takeOverTicket(socket, id).catch((err) => handleAgentError(socket, err));
            break;
          }
          case "agent:close": {
            const id = typeof parsed.ticketId === "string" ? parsed.ticketId : "";
            if (id) closeTicket(socket, id).catch((err) => handleAgentError(socket, err));
            break;
          }
          case "agent:leave": {
            const id = typeof parsed.ticketId === "string" ? parsed.ticketId : "";
            if (id) removeFromGroup(id, socket);
            break;
          }
          case "chat": {
            const id = typeof parsed.ticketId === "string" ? parsed.ticketId : "";
            const content = normalizeContent(parsed.content);
            if (id && content) {
              handleAgentMessage(socket, id, content).catch((err) =>
                handleAgentError(socket, err),
              );
            }
            break;
          }
          default:
            break;
        }
      });

      socket.on("close", () => {
        agentSockets.delete(socket);
        removeAgentFromAllGroups(socket);
        console.log(`[ws:agent] Agen terputus: ${agent.name} (total: ${agentSockets.size})`);
      });

      socket.on("error", (err) => {
        console.error("[ws:agent] Socket error:", err.message);
      });
    })
    .catch((err) => {
      console.error("[ws:agent] Gagal memvalidasi token:", err);
      socket.close(1011, "Internal error");
    });
}

function handleAgentError(socket, err) {
  console.error("[ws:agent] Gagal memproses:", err);
  sendJson(socket, { type: "error", message: "Terjadi kesalahan internal." });
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function attachTicketChat(wss) {
  wss.on("connection", (socket, req) => {
    const { role } = parseQuery(req.url);
    socket.req = req;

    if (role === "agent") {
      handleAgentConnection(socket);
    } else {
      handleUserConnection(socket, req);
    }
  });

  return { ticketGroups };
}

module.exports = { attachTicketChat, broadcastToAgents, getTicketState };