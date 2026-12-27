import { loadConfig } from "../config.js";
import { hashSessionToken, isValidCsrfToken } from "../security/session.js";

const config = loadConfig();

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[config.cookieName];
    if (!token || typeof token !== "string") {
      return res.status(401).json({ error: "Autenticação necessária." });
    }

    const tokenHash = hashSessionToken(token);
    const result = await req.db.query(
      `SELECT u.id, u.name, u.role, u.status
         FROM auth_sessions s
         JOIN app_users u ON u.id = s.user_id
        WHERE s.token_hash = $1
          AND s.expires_at > NOW()
          AND u.status = 'active'
        LIMIT 1`,
      [tokenHash],
    );

    if (result.rowCount !== 1) {
      res.clearCookie(config.cookieName, {
        httpOnly: true,
        secure: config.cookieSecure,
        sameSite: config.cookieSameSite,
        path: "/api",
      });
      return res.status(401).json({ error: "Sessão inválida ou expirada." });
    }

    req.sessionToken = token;
    req.sessionTokenHash = tokenHash;
    req.user = result.rows[0];
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireCsrf(req, res, next) {
  if (!isValidCsrfToken(req.sessionToken, req.get("x-csrf-token"))) {
    return res.status(403).json({ error: "Validação de segurança da requisição falhou." });
  }
  return next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ error: "Acesso restrito ao administrador." });
  }
  return next();
}
