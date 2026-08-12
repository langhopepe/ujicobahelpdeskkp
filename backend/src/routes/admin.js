/**
 * Admin summary endpoints.
 *
 * GET /api/admin/summary
 *   Aggregated stats for the admin dashboard:
 *   - ticket counts (total / open / closed / by live state)
 *   - registered users + message totals
 *   - tickets created / closed per day for the last 7 days
 *   - recent tickets (latest 10)
 *   - per-agent summary (based on the `handledBy` field set when an agent
 *     takes over, replies or closes a ticket).
 */

const express = require("express");

const prisma = require("../config/database");
const { getTicketState } = require("../websocket/ticketChat");

const router = express.Router();

function dayKey(date) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Array of the last `days` day-keys, oldest first. */
function lastDayKeys(days) {
  const keys = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    keys.push(dayKey(d));
  }
  return keys;
}

/**
 * GET /api/admin/summary
 */
router.get("/summary", async (req, res, next) => {
  try {
    const [total, open, closed, users, messages] = await Promise.all([
      prisma.ticket.count(),
      prisma.ticket.count({ where: { status: "OPEN" } }),
      prisma.ticket.count({ where: { status: "CLOSED" } }),
      prisma.registeredUser.count(),
      prisma.message.count(),
    ]);

    // Live state (ai / esc / taken) only applies to OPEN tickets; the map is
    // in-memory so escalated/taken states reset on server restart.
    const openTickets = await prisma.ticket.findMany({
      where: { status: "OPEN" },
      select: { id: true },
    });
    const byState = { ai: 0, esc: 0, taken: 0 };
    for (const t of openTickets) {
      const state = getTicketState(t.id);
      if (byState[state] !== undefined) byState[state] += 1;
    }

    // Last 7 days: tickets created + closed per day.
    const since = new Date();
    since.setDate(since.getDate() - 6);
    since.setHours(0, 0, 0, 0);

    const weekTickets = await prisma.ticket.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true, status: true, updatedAt: true },
    });

    const createdByDay = {};
    const closedByDay = {};
    for (const t of weekTickets) {
      createdByDay[dayKey(t.createdAt)] = (createdByDay[dayKey(t.createdAt)] || 0) + 1;
      if (t.status === "CLOSED") {
        closedByDay[dayKey(t.updatedAt)] = (closedByDay[dayKey(t.updatedAt)] || 0) + 1;
      }
    }
    const last7Days = lastDayKeys(7).map((key) => ({
      date: key,
      created: createdByDay[key] || 0,
      closed: closedByDay[key] || 0,
    }));

    // Recent tickets (latest 10) with a live state badge.
    const recentTickets = await prisma.ticket.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      include: {
        registeredUser: { select: { name: true } },
        _count: { select: { messages: true } },
      },
    });
    const recent = recentTickets.map((t) => ({
      id: t.id,
      token: t.token,
      status: t.status,
      state: getTicketState(t.id),
      handledBy: t.handledBy,
      issueDescription: t.issueDescription,
      createdAt: t.createdAt,
      registeredUser: { name: t.registeredUser.name },
      _count: t._count,
    }));

    // Per-agent summary from the handledBy field.
    const allTickets = await prisma.ticket.findMany({
      select: { handledBy: true, status: true },
    });
    const agentMap = new Map();
    for (const t of allTickets) {
      const name = (t.handledBy || "").trim() || "Belum ditangani agent";
      const entry = agentMap.get(name) || { name, total: 0, open: 0, closed: 0 };
      entry.total += 1;
      if (t.status === "OPEN") entry.open += 1;
      else entry.closed += 1;
      agentMap.set(name, entry);
    }
    const agentSummary = [...agentMap.values()].sort(
      (a, b) => b.total - a.total,
    );

    return res.json({
      counts: { total, open, closed, users, messages, byState },
      last7Days,
      recentTickets: recent,
      agentSummary,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
