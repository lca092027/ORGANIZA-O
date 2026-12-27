import { Router } from "express";
import { requireAuth, requireCsrf } from "../middleware/auth.js";

const router = Router();
const collections = ["events", "transactions", "cards", "bills", "goals"];

function isValidPayload(value) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    collections.every((key) => Array.isArray(value[key])) &&
    Object.keys(value).every((key) => collections.includes(key));
}

router.get("/", requireAuth, async (req, res, next) => {
  try {
    await req.db.query(
      "INSERT INTO user_data (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
      [req.user.id],
    );
    const result = await req.db.query(
      "SELECT payload, revision, updated_at FROM user_data WHERE user_id = $1",
      [req.user.id],
    );
    return res.json(result.rows[0]);
  } catch (error) {
    return next(error);
  }
});

router.put("/", requireAuth, requireCsrf, async (req, res, next) => {
  try {
    const { payload, revision } = req.body || {};
    if (!isValidPayload(payload) || !Number.isSafeInteger(revision) || revision < 0) {
      return res.status(400).json({ error: "Dados ou revisão inválidos." });
    }
    if (Buffer.byteLength(JSON.stringify(payload), "utf8") > 900_000) {
      return res.status(413).json({ error: "O conjunto de dados excede o limite permitido." });
    }

    await req.db.query(
      "INSERT INTO user_data (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
      [req.user.id],
    );
    const result = await req.db.query(
      `UPDATE user_data
          SET payload = $1::jsonb, revision = revision + 1, updated_at = NOW()
        WHERE user_id = $2 AND revision = $3
        RETURNING payload, revision, updated_at`,
      [JSON.stringify(payload), req.user.id, revision],
    );

    if (!result.rowCount) {
      return res.status(409).json({
        error: "Os dados foram alterados em outra sessão. Atualize antes de salvar.",
      });
    }
    return res.json(result.rows[0]);
  } catch (error) {
    return next(error);
  }
});

export default router;
