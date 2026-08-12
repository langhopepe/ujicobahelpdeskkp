/**
 * Centralized Prisma Client instance.
 *
 * Prisma 7 requires a driver adapter; we use the MariaDB adapter
 * (compatible with MySQL). The DATABASE_URL is parsed into explicit
 * host/port/user/password/database fields because the mariadb driver's
 * `connectionString` parsing is unreliable.
 */

require("dotenv").config();

const { PrismaClient } = require("@prisma/client");
const { PrismaMariaDb } = require("@prisma/adapter-mariadb");

function parseDatabaseUrl(url) {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username),
    password: parsed.password ? decodeURIComponent(parsed.password) : "",
    database: parsed.pathname.replace(/^\//, ""),
  };
}

const { host, port, user, password, database } = parseDatabaseUrl(
  process.env.DATABASE_URL,
);

// Aiven (and most hosted MySQL) require TLS. Enabled via DB_SSL=true.
const sslOptions =
  process.env.DB_SSL === "true"
    ? {
        enabled: true,
        rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false",
      }
    : undefined;

const adapter = new PrismaMariaDb({
  host,
  port,
  user,
  password,
  database,
  connectTimeout: 5000,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 5,
  ssl: sslOptions,
});

const prisma = new PrismaClient({ adapter });

module.exports = prisma;
