import { fileURLToPath } from "node:url";
import { runner } from "node-pg-migrate";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");

await runner({
  databaseUrl,
  dir: fileURLToPath(new URL("../migrations/", import.meta.url)),
  direction: "up",
  migrationsTable: "pgmigrations",
  advisoryLockMode: "wait",
  checkOrder: true,
  singleTransaction: true,
});
