/**
 * Routes for ticket (/pengaduan) flow.
 *
 * POST /api/pengaduan          - register a complaint (validates the user,
 *                                creates a Ticket + token, sends the email).
 * GET  /api/tickets/:token     - fetch ticket + message history (for the chat UI).
 */

const express = require("express");
const { randomUUID } = require("node:crypto");

const prisma = require("../config/database");
const emailService = require("../services/email.service");
const assignmentService = require("../services/assignment.service");
const { requireAgent } = require("../middleware/auth");
const {
  broadcastToAgents,
  getTicketState,
} = require("../websocket/ticketChat");

const router = express.Router();

const TICKET_BASE_URL =
  process.env.TICKET_BASE_URL || "http://localhost:5173/ticket";

/**
 * POST /api/pengaduan
 * Body: { email, identity_number, issue_description }
 */
router.post("/pengaduan", async (req, res, next) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const identityNumber =
      typeof req.body?.identity_number === "string"
        ? req.body.identity_number.trim()
        : "";
    const issueDescription =
      typeof req.body?.issue_description === "string"
        ? req.body.issue_description.trim()
        : "";

    if (!email || !identityNumber || !issueDescription) {
      return res.status(400).json({
        error:
          "Field email, identity_number, dan issue_description wajib diisi.",
      });
    }

    // Validate the applicant against the RegisteredUser table. Both email and
    // identity_number must match a single registered user.
    const user = await prisma.registeredUser.findFirst({
      where: { email, identityNumber },
    });

    if (!user) {
      return res.status(404).json({
        error:
          "Pengguna tidak terdaftar atau kombinasi email / identity_number tidak cocok.",
      });
    }

    const token = randomUUID();

    const ticket = await prisma.ticket.create({
      data: {
        token,
        issueDescription,
        registeredUserId: user.id,
      },
      select: { id: true, token: true, status: true, createdAt: true },
    });

    // Round-robin assignment: pick the next agent + email them so they do not
    // need to be online to be notified of the new ticket.
    const { agent: assignedAgent } = await assignmentService.assignTicket({
      ticketId: ticket.id,
      ticketShort: ticket.token.slice(0, 8),
      issueDescription,
    });

    // Live-notify connected agent dashboards about the new ticket.
    broadcastToAgents({
      type: "ticket:new",
      ticket: {
        id: ticket.id,
        token: ticket.token,
        status: ticket.status,
        issueDescription,
        createdAt: ticket.createdAt,
        agentId: assignedAgent?.id ?? null,
        registeredUser: { id: user.id, name: user.name, email: user.email },
      },
    });

    // Send the tracking/chat link via email (non-fatal if SMTP is unavailable).
    const emailResult = await emailService.sendTicketCreatedEmail({
      to: user.email,
      name: user.name,
      token: ticket.token,
    });

    return res.status(201).json({
      message: emailResult.sent
        ? "Pengaduan berhasil didaftarkan. Periksa email Anda untuk link tiket."
        : "Pengaduan berhasil didaftarkan. Gunakan link di bawah untuk membuka tiket.",
      ticket: {
        id: ticket.id,
        token: ticket.token,
        status: ticket.status,
        link: `${TICKET_BASE_URL}/${ticket.token}`,
      },
      email: emailResult,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/tickets?status=OPEN|CLOSED (agent auth required)
 * Returns ticket summaries (for the agent dashboard sidebar / history).
 */
router.get("/tickets", requireAgent, async (req, res, next) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;

    const tickets = await prisma.ticket.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: "desc" },
      include: {
        registeredUser: { select: { id: true, name: true, email: true } },
        agent: { select: { id: true, name: true, email: true } },
        _count: { select: { messages: true } },
      },
    });

    return res.json({
      tickets: tickets.map((ticket) => ({
        ...ticket,
        state: getTicketState(ticket.id),
      })),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/tickets/:token
 * Returns ticket metadata + its message history (for the chat client).
 */
router.get("/tickets/:token", async (req, res, next) => {
  try {
    const ticket = await prisma.ticket.findUnique({
      where: { token: req.params.token },
      include: {
        registeredUser: { select: { id: true, name: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            sender: true,
            content: true,
            createdAt: true,
          },
        },
      },
    });

    if (!ticket) {
      return res.status(404).json({ error: "Tiket tidak ditemukan." });
    }

    return res.json({
      ticket: { ...ticket, state: getTicketState(ticket.id) },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;