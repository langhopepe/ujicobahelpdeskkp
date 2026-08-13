/**
 * Helpdesk Backend - Entry point.
 *
 * Phase 2: REST API (complaint registration + email), WebSocket ticket chat,
 * and Gemini AI replies. Phase 1 infrastructure (CORS, logging, health check,
 * error handling, Prisma wiring) is preserved.
 *
 * Run with: node src/server.js
 */

require("dotenv").config();

const http = require("http");
const express = require("express");
const cors = require("cors");
const { WebSocketServer } = require("ws");

const prisma = require("./config/database");
const pengaduanRoutes = require("./routes/pengaduan");
const adminRoutes = require("./routes/admin");
const agentRoutes = require("./routes/agent");
const { attachTicketChat } = require("./websocket/ticketChat");

const PORT = Number(process.env.PORT) || 5000;

const app = express();

// CORS: API-only usage. The frontend is served from a separate origin /
// dev server. Tighten the origin allow-list in production.
app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "*",
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ---------------------------------------------------------------------------
// Basic request logging
// ---------------------------------------------------------------------------
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// ---------------------------------------------------------------------------
// REST API routes
// ---------------------------------------------------------------------------
app.use("/api", pengaduanRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/agent", agentRoutes);

// ---------------------------------------------------------------------------
// Health check (useful to verify the server is up)
// ---------------------------------------------------------------------------
app.get("/health", (_req, res) => {
  res.json({ status: "ok", uptime: process.uptime() });
});

// ---------------------------------------------------------------------------
// HTTP server + WebSocket upgrade / chat
// ---------------------------------------------------------------------------
const server = http.createServer(app);

const wss = new WebSocketServer({ server });

// Attach the ticket-chat protocol (token validation, grouping, Gemini flow).
attachTicketChat(wss);

wss.on("connection", () => {
  console.log(
    `[${new Date().toISOString()}] WebSocket client connected (total: ${wss.clients.size})`,
  );
});

// ---------------------------------------------------------------------------
// Error handling
// ---------------------------------------------------------------------------
app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error(`[${new Date().toISOString()}] Error:`, err);
  res.status(500).json({ error: "Internal server error" });
});

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
async function start() {
  try {
    // Verify the database connection on startup so misconfigurations fail fast.
    await prisma.$connect();
    console.log("Database connected");

    server.listen(PORT, () => {
      console.log(`Server berjalan di http://localhost:${PORT}`);
      console.log(`WebSocket upgrade tersedia di ws://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("Gagal menghubungkan ke database:", err);
    process.exit(1);
  }
}

process.on("SIGINT", async () => {
  console.log("Menutup server...");
  await prisma.$disconnect();
  server.close(() => process.exit(0));
});

process.on("SIGTERM", async () => {
  console.log("Menutup server...");
  await prisma.$disconnect();
  server.close(() => process.exit(0));
});

start();
