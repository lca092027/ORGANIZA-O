import { randomUUID } from "node:crypto";
import { Router } from "express";
import argon2 from "argon2";
import { normalizeCpf, isValidCpf } from "../security/cpf.js";
import { requireAuth, requireAdmin, requireCsrf } from "../middleware/auth.js";

const router = Router();
const argonOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

router.get("/users", requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const result = await req.db.query(
      "SELECT id, name, cpf, role, status, created_at FROM app_users ORDER BY created_at DESC",
    );
    return res.json({ users: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.post("/users", requireAuth, requireCsrf, requireAdmin, async (req, res, next) => {
  const name = String(req.body?.name || "").trim();
  const cpf = normalizeCpf(req.body?.cpf);
  const temporaryPassword = req.body?.temporaryPassword;

  if (!name || name.length > 120 || !isValidCpf(cpf) ||
      typeof temporaryPassword !== "string" ||
      temporaryPassword.length < 12 || temporaryPassword.length > 128) {
    return res.status(400).json({
      error: "Informe nome, CPF válido e senha inicial de 12 a 128 caracteres.",
    });
  }

  const client = await req.db.connect();
  try {
    const passwordHash = await argon2.hash(temporaryPassword, argonOptions);
    const id = randomUUID();

    await client.query("BEGIN");
    await client.query(
      "INSERT INTO app_users (id, name, cpf, password_hash, role, status, created_by) VALUES ($1, $2, $3, $4, 'user', 'active', $5)",
      [id, name, cpf, passwordHash, req.user.id],
    );
    await client.query("INSERT INTO user_data (user_id) VALUES ($1)", [id]);
    await client.query("COMMIT");

    return res.status(201).json({
      user: { id, name, cpf, role: "user", status: "active" },
    });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      return res.status(409).json({ error: "CPF já cadastrado." });
    }
    return next(error);
  } finally {
    client.release();
  }
});

router.patch("/users/:id/status", requireAuth, requireCsrf, requireAdmin, async (req, res, next) => {
  try {
    const status = req.body?.status;
    if (!["active", "blocked"].includes(status)) {
      return res.status(400).json({ error: "Situação inválida." });
    }

    const result = await req.db.query(
      "UPDATE app_users SET status = $1 WHERE id = $2 AND role = 'user' RETURNING id, name, status",
      [status, req.params.id],
    );
    if (!result.rowCount) return res.status(404).json({ error: "Usuário não encontrado." });

    if (status === "blocked") {
      await req.db.query("DELETE FROM auth_sessions WHERE user_id = $1", [req.params.id]);
    }
    return res.json({ user: result.rows[0] });
  } catch (error) {
    return next(error);
  }
});

export default router;
