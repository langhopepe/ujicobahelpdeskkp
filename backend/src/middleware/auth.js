/**
 * Auth middleware for agent/admin REST endpoints.
 *
 * - `requireAgent`  -> any active agent (AGENT or ADMIN).
 * - `requireAdmin`  -> ADMIN only.
 *
 * The validated agent is attached to `req.agent`.
 */

const prisma = require("../config/database");
const { extractBearerToken, verifyToken } = require("../services/auth.service");

async function requireAgent(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Autentikasi diperlukan." });
  }

  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: "Sesi tidak valid atau telah kedaluwarsa." });
  }

  const agent = await prisma.agent
    .findUnique({ where: { id: payload.sub } })
    .catch(() => null);

  if (!agent) {
    return res.status(401).json({ error: "Akun agent tidak ditemukan." });
  }
  if (!agent.active) {
    return res.status(403).json({ error: "Akun agent dinonaktifkan." });
  }

  req.agent = agent;
  return next();
}

async function requireAdmin(req, res, next) {
  await requireAgent(req, res, () => {
    if (req.agent?.role !== "ADMIN") {
      return res.status(403).json({ error: "Hanya dapat diakses oleh admin." });
    }
    return next();
  });
}

module.exports = { requireAgent, requireAdmin };