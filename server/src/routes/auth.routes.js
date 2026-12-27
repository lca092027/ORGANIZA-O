import { randomUUID, randomBytes } from "node:crypto";
import { Router } from "express";
import argon2 from "argon2";
import rateLimit from "express-rate-limit";
import { normalizeCpf, isValidCpf } from "../security/cpf.js";
import {
  createCsrfToken, createSessionToken, hashSessionToken,
  sessionCookieOptions, clearSessionCookieOptions, sessionExpiryDate,
} from "../security/session.js";
import { requireAuth, requireCsrf } from "../middleware/auth.js";
import { loadConfig } from "../config.js";

const config = loadConfig();
const router = Router();
const argonOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};
const dummyHash = await argon2.hash(randomBytes(32).toString("hex"), argonOptions);
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Muitas tentativas. Aguarde antes de tentar novamente." },
});

function safeUser(user) {
  return { id: user.id, name: user.name, role: user.role };
}

router.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const cpf = normalizeCpf(req.body?.cpf);
    const password = req.body?.password;
    const cpfIsValid = isValidCpf(cpf);
    const userResult = cpfIsValid
      ? await req.db.query(
          "SELECT id, name, password_hash, role, status FROM app_users WHERE cpf = $1 LIMIT 1",
          [cpf],
        )
      : { rows: [] };
    const user = userResult.rows[0];
    const hashToVerify = user?.password_hash || dummyHash;
    const passwordWellFormed = typeof password === "string" &&
      password.length >= 1 && password.length <= 128;
    const passwordMatches = await argon2.verify(
      hashToVerify,
      passwordWellFormed ? password : "invalid-password",
    );

    if (!cpfIsValid || !passwordWellFormed || !user ||
        user.status !== "active" || !passwordMatches) {
      return res.status(401).json({ error: "CPF ou senha inválidos." });
    }

    const sessionToken = createSessionToken();
    const tokenHash = hashSessionToken(sessionToken);
    await req.db.query("DELETE FROM auth_sessions WHERE expires_at <= NOW()");
    await req.db.query(
      "INSERT INTO auth_sessions (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)",
      [randomUUID(), user.id, tokenHash, sessionExpiryDate()],
    );

    res.cookie(config.cookieName, sessionToken, sessionCookieOptions());
    return res.status(200).json({
      user: safeUser(user),
      csrfToken: createCsrfToken(sessionToken),
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: safeUser(req.user) });
});

router.get("/csrf", requireAuth, (req, res) => {
  res.json({ csrfToken: createCsrfToken(req.sessionToken) });
});

router.post("/logout", requireAuth, requireCsrf, async (req, res, next) => {
  try {
    await req.db.query("DELETE FROM auth_sessions WHERE token_hash = $1", [req.sessionTokenHash]);
    res.clearCookie(config.cookieName, clearSessionCookieOptions());
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

router.post("/change-password", requireAuth, requireCsrf, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== "string" || currentPassword.length < 1 ||
        currentPassword.length > 128 || typeof newPassword !== "string" ||
        newPassword.length < 12 || newPassword.length > 128) {
      return res.status(400).json({ error: "A nova senha deve ter entre 12 e 128 caracteres." });
    }

    const result = await req.db.query(
      "SELECT password_hash FROM app_users WHERE id = $1",
      [req.user.id],
    );
    if (result.rowCount !== 1 ||
        !(await argon2.verify(result.rows[0].password_hash, currentPassword))) {
      return res.status(401).json({ error: "Senha atual inválida." });
    }

    const passwordHash = await argon2.hash(newPassword, argonOptions);
    await req.db.query("UPDATE app_users SET password_hash = $1 WHERE id = $2", [passwordHash, req.user.id]);
    await req.db.query("DELETE FROM auth_sessions WHERE user_id = $1", [req.user.id]);
    res.clearCookie(config.cookieName, clearSessionCookieOptions());
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

export default router;
