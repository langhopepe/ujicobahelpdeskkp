// Prisma configuration. Loads .env, points at the MySQL datasource,
// and configures the seed command used by `npx prisma db seed`.
// See: https://pris.ly/prisma-config-env-vars
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.js",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
