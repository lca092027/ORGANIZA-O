import pg from "pg";
import { loadConfig } from "./config.js";

const { Pool } = pg;
const config = loadConfig();

export const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: config.pgSslMode === "disable" ? false : { rejectUnauthorized: true },
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on("error", (error) => {
  console.error("Erro inesperado no pool PostgreSQL:", error.message);
});
