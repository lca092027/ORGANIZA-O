import { readFile } from "node:fs/promises";
import { pool } from "../db.js";

try {
  const migration = await readFile(
    new URL("../../migrations/001_initial_schema.sql", import.meta.url),
    "utf8",
  );
  await pool.query(migration);
  console.log("Migração inicial aplicada.");
} catch (error) {
  console.error("Falha ao aplicar migração:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
