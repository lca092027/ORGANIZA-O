import "dotenv/config";

const sameSiteValues = new Set(["lax", "strict", "none"]);

export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || "development";
  const cookieSecure = env.COOKIE_SECURE === undefined
    ? nodeEnv === "production"
    : env.COOKIE_SECURE === "true";
  const cookieSameSite = (env.COOKIE_SAME_SITE || "lax").toLowerCase();
  const sessionTtlHours = Number(env.SESSION_TTL_HOURS || 168);

  if (!env.DATABASE_URL) throw new Error("DATABASE_URL não configurada.");
  if (!env.APP_ORIGIN) throw new Error("APP_ORIGIN não configurada.");
  if (!env.CSRF_SECRET || Buffer.byteLength(env.CSRF_SECRET) < 32) {
    throw new Error("CSRF_SECRET precisa ter pelo menos 32 bytes.");
  }
  if (!sameSiteValues.has(cookieSameSite)) throw new Error("COOKIE_SAME_SITE inválido.");
  if (cookieSameSite === "none" && !cookieSecure) {
    throw new Error("COOKIE_SAME_SITE=none exige COOKIE_SECURE=true.");
  }
  if (!Number.isInteger(sessionTtlHours) || sessionTtlHours < 1 || sessionTtlHours > 720) {
    throw new Error("SESSION_TTL_HOURS deve estar entre 1 e 720.");
  }

  let appOrigin;
  try {
    appOrigin = new URL(env.APP_ORIGIN).origin;
  } catch {
    throw new Error("APP_ORIGIN inválida.");
  }

  if (nodeEnv === "production" && !cookieSecure) {
    throw new Error("COOKIE_SECURE=true é obrigatório em produção.");
  }

  return {
    nodeEnv,
    port: Number(env.PORT || 3000),
    databaseUrl: env.DATABASE_URL,
    pgSslMode: env.PGSSLMODE || "disable",
    appOrigin,
    cookieName: env.COOKIE_NAME || "mo_session",
    cookieSecure,
    cookieSameSite,
    sessionTtlHours,
    csrfSecret: env.CSRF_SECRET,
    trustProxy: env.TRUST_PROXY === "1",
  };
}
