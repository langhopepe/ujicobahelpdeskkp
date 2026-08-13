/**
 * Auth service.
 *
 * Password hashing uses Node's built-in `crypto.scrypt` (no external bcrypt
 * dependency). Session tokens are HMAC-SHA256 signed JWT-like tokens that use
 * `JWT_SECRET` from .env.
 *
 * Stored password format: "scrypt$<saltHex>$<hashHex>"
 */

require("dotenv").config();

const crypto = require("node:crypto");

const KEY_LEN = 64;

function scryptDerive(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, KEY_LEN, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const key = await scryptDerive(password, salt);
  return `scrypt$${salt}$${key.toString("hex")}`;
}

async function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const expected = parts[2];
  const key = await scryptDerive(password, salt);
  const actualHex = key.toString("hex");
  const a = Buffer.from(actualHex, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Token (HMAC-SHA256 JWT-like)
// ---------------------------------------------------------------------------

const TOKEN_TTL_SECONDS = 12 * 60 * 60; // 12 jam

function base64UrlEncode(buffer) {
  return Buffer.from(buffer).toString("base64url");
}

function base64UrlDecode(value) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function getSecret() {
  const secret = process.env.JWT_SECRET || "change-me-in-production";
  if (!secret || secret === "change-me-in-production") {
    console.warn("[auth] JWT_SECRET masih default — set di .env untuk produksi!");
  }
  return secret;
}

function sign(payload) {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const signature = crypto
    .createHmac("sha256", getSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${signature}`;
}

/**
 * Issue a token for an agent.
 * @param {{id: string, email: string, name: string, role: string}} agent
 */
function signAgentToken(agent) {
  const now = Math.floor(Date.now() / 1000);
  return sign({
    sub: agent.id,
    email: agent.email,
    name: agent.name,
    role: agent.role,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  });
}

/**
 * Verify a token and return its payload, or null when invalid/expired.
 */
function verifyToken(token) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const [header, body, signature] = token.split(".");
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(`${header}.${body}`)
    .digest();
  const actual = Buffer.from(signature || "", "base64url");
  if (expected.length !== actual.length) return null;
  let parts;
  try {
    parts = JSON.parse(base64UrlDecode(body));
  } catch {
    return null;
  }
  if (!parts || typeof parts !== "object" || !parts.sub) return null;
  if (parts.exp && parts.exp < Math.floor(Date.now() / 1000)) return null;
  return parts;
}

function extractBearerToken(req) {
  const header = req.headers.authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1] : null;
}

module.exports = {
  hashPassword,
  verifyPassword,
  signAgentToken,
  verifyToken,
  extractBearerToken,
};