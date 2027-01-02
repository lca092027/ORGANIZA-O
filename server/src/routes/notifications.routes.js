import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import webpush from "web-push";
import { randomUUID } from "node:crypto";
import { requireAuth, requireCsrf } from "../middleware/auth.js";

const router = Router();
const publicKey = process.env.VAPID_PUBLIC_KEY || "";
const privateKey = process.env.VAPID_PRIVATE_KEY || "";
const configuredSubject = (process.env.VAPID_SUBJECT || "mailto:admin@example.com").trim();
const subject = configuredSubject.startsWith("mailto:") || configuredSubject.startsWith("https://")
  ? configuredSubject
  : `mailto:${configuredSubject}`;
const cronSecret = process.env.NOTIFICATIONS_CRON_SECRET || "";
const vapidReady = Boolean(publicKey && privateKey);

if (vapidReady) {
  webpush.setVapidDetails(subject, publicKey, privateKey);
}

function validTimezone(value) {
  if (typeof value !== "string" || value.length > 80) return "America/Sao_Paulo";
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: value });
    return value;
  } catch {
    return "America/Sao_Paulo";
  }
}

function validPushEndpoint(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return host === "fcm.googleapis.com" ||
      host.endsWith(".push.apple.com") ||
      host.endsWith(".push.services.mozilla.com") ||
      host === "updates.push.services.mozilla.com";
  } catch {
    return false;
  }
}

function localParts(date, timezone) {
  const values = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const p = Object.fromEntries(values.map((part) => [part.type, part.value]));
  return {
    date: p.year + "-" + p.month + "-" + p.day,
    hour: Number(p.hour),
    minute: Number(p.minute),
  };
}

function calendarDayDifference(targetDate, currentDate) {
  const [ty, tm, td] = targetDate.split("-").map(Number);
  const [cy, cm, cd] = currentDate.split("-").map(Number);
  if (![ty, tm, td, cy, cm, cd].every(Number.isInteger)) return null;
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(cy, cm - 1, cd)) / 86_400_000);
}

function localDateTimeToUtc(dateText, timeText, timezone) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(timeText)) {
    return null;
  }
  const dateParts = dateText.split("-").map(Number);
  const timeParts = timeText.split(":").map(Number);
  const desired = Date.UTC(dateParts[0], dateParts[1] - 1, dateParts[2], timeParts[0], timeParts[1]);
  let guess = desired;
  for (let i = 0; i < 3; i += 1) {
    const local = localParts(new Date(guess), timezone);
    const [year, month, day] = local.date.split("-").map(Number);
    const represented = Date.UTC(year, month - 1, day, local.hour, local.minute);
    guess += desired - represented;
  }
  return new Date(guess);
}

async function sendToSubscription(db, subscription, payload, reminder) {
  const inserted = await db.query(
    `INSERT INTO notification_deliveries
       (subscription_id, record_type, record_id, reminder_key)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING
     RETURNING subscription_id`,
    [subscription.id, reminder.type, reminder.recordId, reminder.key],
  );
  if (!inserted.rowCount) return false;

  try {
    const browserSubscription = {
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth },
    };
    await webpush.sendNotification(browserSubscription, JSON.stringify(payload), {
      TTL: 86_400,
      urgency: "normal",
    });
    return true;
  } catch (error) {
    if (error.statusCode === 404 || error.statusCode === 410) {
      await db.query("DELETE FROM push_subscriptions WHERE id = $1", [subscription.id]);
    }
    await db.query(
      `DELETE FROM notification_deliveries
        WHERE subscription_id = $1 AND record_type = $2 AND record_id = $3 AND reminder_key = $4`,
      [subscription.id, reminder.type, reminder.recordId, reminder.key],
    );
    return false;
  }
}

function notificationPayload(title, body, tag) {
  return {
    title,
    body,
    tag,
    url: "/",
  };
}

router.get("/config", (_req, res) => {
  return res.json({ enabled: vapidReady, publicKey: vapidReady ? publicKey : null });
});

router.get("/status", requireAuth, async (req, res, next) => {
  try {
    const result = await req.db.query(
      "SELECT COUNT(*)::int AS devices FROM push_subscriptions WHERE user_id = $1",
      [req.user.id],
    );
    const devices = result.rows[0]?.devices || 0;
    return res.json({ enabled: devices > 0, devices, configured: vapidReady });
  } catch (error) {
    return next(error);
  }
});

router.post("/subscribe", requireAuth, requireCsrf, async (req, res, next) => {
  try {
    if (!vapidReady) {
      return res.status(503).json({ error: "O serviço de notificações ainda não foi configurado." });
    }
    const subscription = req.body?.subscription;
    const endpoint = subscription?.endpoint;
    const p256dh = subscription?.keys?.p256dh;
    const auth = subscription?.keys?.auth;
    if (typeof endpoint !== "string" || endpoint.length > 2048 ||
        !validPushEndpoint(endpoint) ||
        typeof p256dh !== "string" || p256dh.length > 256 ||
        typeof auth !== "string" || auth.length > 256) {
      return res.status(400).json({ error: "Assinatura de notificações inválida." });
    }

    const timezone = validTimezone(req.body?.timezone);
    await req.db.query(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, timezone)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (endpoint) DO UPDATE
         SET user_id = EXCLUDED.user_id,
             p256dh = EXCLUDED.p256dh,
             auth = EXCLUDED.auth,
             timezone = EXCLUDED.timezone,
             updated_at = NOW()`,
      [randomUUID(), req.user.id, endpoint, p256dh, auth, timezone],
    );
    return res.status(201).json({ enabled: true });
  } catch (error) {
    return next(error);
  }
});

router.post("/unsubscribe", requireAuth, requireCsrf, async (req, res, next) => {
  try {
    const endpoint = req.body?.endpoint;
    if (typeof endpoint !== "string" || endpoint.length > 2048) {
      return res.status(400).json({ error: "Dispositivo inválido." });
    }
    await req.db.query(
      "DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2",
      [req.user.id, endpoint],
    );
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

router.post("/test", requireAuth, requireCsrf, async (req, res, next) => {
  try {
    if (!vapidReady) {
      return res.status(503).json({ error: "O serviço de notificações ainda não foi configurado." });
    }
    const result = await req.db.query(
      "SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1",
      [req.user.id],
    );
    if (!result.rowCount) {
      return res.status(404).json({ error: "Nenhum dispositivo está inscrito para receber notificações." });
    }

    const payload = notificationPayload(
      "Minha Organização",
      "As notificações estão ativadas neste dispositivo.",
      "mo-test",
    );
    const outcomes = await Promise.all(result.rows.map(async (subscription) => {
      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        }, JSON.stringify(payload), { TTL: 300, urgency: "normal" });
        return true;
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          await req.db.query("DELETE FROM push_subscriptions WHERE id = $1", [subscription.id]);
        }
        return false;
      }
    }));
    const sent = outcomes.filter(Boolean).length;
    if (!sent) return res.status(502).json({ error: "Não foi possível enviar o teste ao dispositivo." });
    return res.json({ sent });
  } catch (error) {
    return next(error);
  }
});

router.post("/dispatch", async (req, res, next) => {
  const providedBytes = Buffer.from(req.get("authorization") || "");
  const expectedBytes = Buffer.from("Bearer " + cronSecret);
  const authorized = Boolean(cronSecret) && providedBytes.length === expectedBytes.length &&
    timingSafeEqual(providedBytes, expectedBytes);
  if (!authorized) return res.status(401).json({ error: "Não autorizado." });
  if (!vapidReady) return res.status(503).json({ error: "Notificações push não configuradas." });

  try {
    const result = await req.db.query(
      `SELECT s.id AS subscription_id, s.endpoint, s.p256dh, s.auth, s.timezone, d.payload
         FROM push_subscriptions s
         JOIN app_users u ON u.id = s.user_id AND u.status = 'active'
         LEFT JOIN user_data d ON d.user_id = s.user_id
        ORDER BY s.created_at ASC`,
    );

    let checked = 0;
    let sent = 0;
    const now = new Date();

    for (const subscription of result.rows) {
      const timezone = validTimezone(subscription.timezone);
      const localNow = localParts(now, timezone);
      const payload = subscription.payload || {};
      const bills = Array.isArray(payload.bills) ? payload.bills : [];
      const events = Array.isArray(payload.events) ? payload.events : [];

      for (const bill of bills) {
        if (bill.paid || typeof bill.id !== "string" || typeof bill.date !== "string") continue;
        const difference = calendarDayDifference(bill.date, localNow.date);
        if (difference === null || localNow.hour < 9) continue;

        let key = null;
        let body = "";
        if (difference === 3) {
          key = "bill-3-days";
          body = "Uma conta vence em 3 dias. Consulte a aba Contas.";
        } else if (difference === 1) {
          key = "bill-1-day";
          body = "Uma conta vence amanhã. Consulte a aba Contas.";
        } else if (difference === 0) {
          key = "bill-due";
          body = "Uma conta vence hoje. Consulte a aba Contas.";
        } else if (difference === -1) {
          key = "bill-overdue-" + localNow.date;
          body = "Uma conta continua vencida e marcada como não paga. Confira a aba Contas.";
        }
        if (!key) continue;

        checked += 1;
        const delivered = await sendToSubscription(
          req.db,
          {
            id: subscription.subscription_id,
            endpoint: subscription.endpoint,
            p256dh: subscription.p256dh,
            auth: subscription.auth,
          },
          notificationPayload("Minha Organização", body, "mo-bill-" + bill.id + "-" + key),
          { type: "bill", recordId: bill.id, key },
        );
        if (delivered) sent += 1;
      }

      for (const event of events) {
        if (typeof event.id !== "string" || typeof event.date !== "string" ||
            typeof event.time !== "string" || !event.time) continue;
        const eventInstant = localDateTimeToUtc(event.date, event.time, timezone);
        if (!eventInstant) continue;
        const minutesUntil = (eventInstant.getTime() - now.getTime()) / 60_000;
        if (minutesUntil <= 0 || minutesUntil > 30) continue;

        checked += 1;
        const key = "event-30-min";
        const delivered = await sendToSubscription(
          req.db,
          {
            id: subscription.subscription_id,
            endpoint: subscription.endpoint,
            p256dh: subscription.p256dh,
            auth: subscription.auth,
          },
          notificationPayload(
            "Minha Organização",
            "Um compromisso está previsto para começar em aproximadamente 30 minutos.",
            "mo-event-" + event.id,
          ),
          { type: "event", recordId: event.id, key },
        );
        if (delivered) sent += 1;
      }
    }

    return res.json({ ok: true, subscriptions: result.rowCount, checked, sent });
  } catch (error) {
    return next(error);
  }
});

export default router;
