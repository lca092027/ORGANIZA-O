import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { loadConfig } from "../config.js";

const config = loadConfig();

export function createSessionToken() {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function createCsrfToken(sessionToken) {
  return createHmac("sha256", config.csrfSecret).update(sessionToken).digest("hex");
}

export function isValidCsrfToken(sessionToken, suppliedToken) {
  if (typeof suppliedToken !== "string" || !/^[a-f0-9]{64}$/i.test(suppliedToken)) {
    return false;
  }
  const expected = Buffer.from(createCsrfToken(sessionToken), "hex");
  const supplied = Buffer.from(suppliedToken, "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: "/api",
    maxAge: config.sessionTtlHours * 60 * 60 * 1000,
  };
}

export function clearSessionCookieOptions() {
  const { maxAge, ...options } = sessionCookieOptions();
  return options;
}

export function sessionExpiryDate() {
  return new Date(Date.now() + config.sessionTtlHours * 60 * 60 * 1000);
}
