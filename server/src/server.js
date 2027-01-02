import express from "express";
import { fileURLToPath } from "node:url";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { pool } from "./db.js";
import { loadConfig } from "./config.js";
import authRoutes from "./routes/auth.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import dataRoutes from "./routes/data.routes.js";
import notificationRoutes from "./routes/notifications.routes.js";

const config = loadConfig();
const app = express();
const webRoot = fileURLToPath(new URL("../../", import.meta.url));

app.set("trust proxy", 1);
app.disable("x-powered-by");
// Inline scripts/styles in the legacy PWA require a CSP refactor before a strict policy can be enabled.
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    const origin = req.get("origin");
    const expectedOrigin = `${req.protocol}://${req.get("host")}`;
    if (origin && origin !== expectedOrigin) {
      return res.status(403).json({ error: "Origem não autorizada." });
    }
  }
  req.db = pool;
  return next();
});

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    return res.json({ status: "ok" });
  } catch {
    return res.status(503).json({ status: "unavailable" });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/data", dataRoutes);
app.use("/api/notifications", notificationRoutes);

// Serve the existing PWA and API from one origin so HttpOnly session cookies work reliably.
app.use(express.static(webRoot, { index: "index.html", fallthrough: true }));

app.use((error, _req, res, _next) => {
  console.error("Erro na API:", error.message);
  if (error.code === "23505") {
    return res.status(409).json({ error: "Registro já existente." });
  }
  return res.status(500).json({ error: "Erro interno do servidor." });
});

app.listen(config.port, "0.0.0.0", () => {
  console.log(`Minha Organização API disponível na porta ${config.port}`);
});
