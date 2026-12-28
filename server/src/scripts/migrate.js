import "dotenv/config";
import pg from "pg";
import { readFile } from "node:fs/promises";

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Defina DIRECT_URL ou DATABASE_URL para aplicar a migração.");
}

const sslMode = process.env.PGSSLMODE ||
  (process.env.NODE_ENV === "production" ? "require" : "disable");
const client = new pg.Client({
  connectionString,
  ssl: sslMode === "disable" ? false : { rejectUnauthorized: true },
});

try {
  const migration = await readFile(
    new URL("../../migrations/001_initial_schema.sql", import.meta.url),
    "utf8",
  );
  await client.connect();
  await client.query(migration);
  console.log("Migração inicial aplicada.");
} catch (error) {
  console.error("Falha ao aplicar migração:", error.message);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
