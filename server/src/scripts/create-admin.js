import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import { pool } from "../db.js";
import { normalizeCpf, isValidCpf } from "../security/cpf.js";

const name = String(process.env.ADMIN_NAME || "").trim();
const cpf = normalizeCpf(process.env.ADMIN_CPF);
const password = process.env.ADMIN_PASSWORD;
const resetRequested = process.env.ADMIN_RESET_PASSWORD === "true";

const argonOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

function validatePassword(value) {
  return typeof value === "string" && value.length >= 16 && value.length <= 128;
}

async function createInitialAdmin() {
  if (!name || name.length > 120 || !isValidCpf(cpf) || !validatePassword(password)) {
    throw new Error(
      "Defina ADMIN_NAME, ADMIN_CPF válido e ADMIN_PASSWORD com 16 a 128 caracteres."
    );
  }

  const passwordHash = await argon2.hash(password, argonOptions);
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
    console.log("Administrador inicial criado.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function resetExistingAdmin(adminId) {
  if (!validatePassword(password)) {
    throw new Error(
      "Para redefinir a senha, defina ADMIN_PASSWORD com 16 a 128 caracteres."
    );
  }

  const passwordHash = await argon2.hash(password, argonOptions);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const updated = await client.query(
      "UPDATE app_users SET password_hash = $1 WHERE id = $2 AND role = 'admin'",
      [passwordHash, adminId],
    );
    if (updated.rowCount !== 1) {
      throw new Error("Não foi possível localizar o administrador para redefinição.");
    }
    await client.query("DELETE FROM auth_sessions WHERE user_id = $1", [adminId]);
    await client.query("COMMIT");
    console.log("Senha do administrador redefinida; sessões antigas revogadas. Os dados foram preservados.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

try {
  const existing = await pool.query(
    "SELECT id FROM app_users WHERE role = 'admin' LIMIT 1"
  );

  if (!existing.rowCount) {
    await createInitialAdmin();
  } else if (resetRequested) {
    await resetExistingAdmin(existing.rows[0].id);
  } else {
    console.log("Administrador inicial já existe; nenhum dado foi alterado.");
  }
} catch (error) {
  console.error("Não foi possível concluir a operação do administrador:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
