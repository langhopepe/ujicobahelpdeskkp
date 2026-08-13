/**
 * Agent authentication routes.
 *
 * POST /api/agent/login  - { email, password } -> { token, agent }
 * GET  /api/agent/me     - current agent (Bearer token)
 */

const express = require("express");

const prisma = require("../config/database");
const { verifyPassword, signAgentToken } = require("../services/auth.service");
const { requireAgent } = require("../middleware/auth");

const router = express.Router();

function publicAgent(agent) {
  return {
    id: agent.id,
    email: agent.email,
    name: agent.name,
    role: agent.role,
    active: agent.active,
  };
}

/**
 * POST /api/agent/login
 */
router.post("/login", async (req, res, next) => {
  try {
    const email =
      typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!email || !password) {
      return res
        .status(400)
        .json({ error: "Email dan password wajib diisi." });
    }

    const agent = await prisma.agent.findUnique({ where: { email } });
    if (!agent) {
      return res
        .status(401)
        .json({ error: "Email atau password salah." });
    }
    if (!agent.active) {
      return res
        .status(403)
        .json({ error: "Akun agent dinonaktifkan. Hubungi admin." });
    }

    const ok = await verifyPassword(password, agent.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: "Email atau password salah." });
    }

    return res.json({ token: signAgentToken(agent), agent: publicAgent(agent) });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/agent/me
 */
router.get("/me", requireAgent, (req, res) => {
  return res.json({ agent: publicAgent(req.agent) });
});

module.exports = router;