import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import { pool } from "../db.js";
import { normalizeCpf, isValidCpf } from "../security/cpf.js";

const name = String(process.env.ADMIN_NAME || "").trim();
const cpf = normalizeCpf(process.env.ADMIN_CPF);
const password = process.env.ADMIN_PASSWORD;

try {
  const configured = Boolean(name || process.env.ADMIN_CPF || password);
  if (!configured) {
    console.log("Cadastro inicial do administrador ignorado: defina ADMIN_NAME, ADMIN_CPF e ADMIN_PASSWORD nas variáveis secretas.");
  } else {
    if (!name || name.length > 120 || !isValidCpf(cpf) ||
        typeof password !== "string" || password.length < 16 || password.length > 128) {
      throw new Error("Defina ADMIN_NAME, um ADMIN_CPF válido e ADMIN_PASSWORD com 16 a 128 caracteres.");
    }

    const existing = await pool.query("SELECT id FROM app_users WHERE role = 'admin' LIMIT 1");
    if (existing.rowCount) {
      console.log("Administrador inicial já existe; nenhum dado foi alterado.");
    } else {
      const passwordHash = await argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 19_456,
        timeCost: 2,
        parallelism: 1,
      });
      const id = randomUUID();
      const client = await pool.connect();

      try {
        await client.query("BEGIN");
        await client.query(
          "INSERT INTO app_users (id, name, cpf, password_hash, role, status) VALUES ($1, $2, $3, $4, 'admin', 'active')",
          [id, name, cpf, passwordHash],
        );
        await client.query("INSERT INTO user_data (user_id) VALUES ($1)", [id]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }

      console.log("Administrador inicial criado. Remova ADMIN_PASSWORD das variáveis após o bootstrap.");
    }
  }
} catch (error) {
  console.error("Não foi possível criar o administrador:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
