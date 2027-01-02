import {
  monitoringSaveSettings,
  monitoringSubscribe,
  monitoringUnsubscribe,
  reminderInbox,
} from "@pflanzendex/core";
import { ChannelsPostgres, IdempotencyPostgres, RemindersPostgres } from "@pflanzendex/db";
import { Hono, type MiddlewareHandler } from "hono";
import type { Pool } from "pg";
import { body, write, type AuthEnv } from "../kernel";
import { fertilizingRoutes } from "./fertilizing-routes";

/** Paths the sign-in guard (bearer token) must cover; `/specimens/:id/fertilizing` is covered by the guard of `/specimens`. */
const MONITORING_PATHS = ["/reminders", "/fertilizing"] as const;

/**
 * Reminders (epic MON), always for the own account (P-04, P-05):
 * `GET /reminders` the in-app inbox, newest first (days with nothing due are not listed; a failed delivery shows its status,
 * FR-MON-08); `GET`/`PUT /reminders/settings` the time of the daily check, quiet hours, pauses per occasion and the days of
 * an overdue measurement (US-MON-08); `GET`/`POST`/`DELETE /reminders/subscriptions` the push subscriptions of the browsers (the list shows endpoints only). The guard is applied here. The fertilizing log (US-MON-09) is `POST /fertilizing` and `GET /specimens/:id/fertilizing`. Writes
 * need an `Idempotency-Key` and go through validating operations (P-03).
 */
export function monitoringRoutes(
  pool: Pool,
  auth: MiddlewareHandler,
  clock: () => Date = () => new Date(),
): Hono<AuthEnv> {
  const reminders = new RemindersPostgres(pool);
  const channels = new ChannelsPostgres(pool);
  const writes = { idempotency: new IdempotencyPostgres(pool) };
  const save = monitoringSaveSettings({ reminders });
  const subscribe = monitoringSubscribe({ channels });
  const unsubscribe = monitoringUnsubscribe({ channels });
  const routes = new Hono<AuthEnv>();
  for (const path of MONITORING_PATHS) routes.use(`${path}/*`, auth);
  routes.get("/reminders", async (c) =>
    c.json({ reminders: await reminderInbox({ reminders }, c.get("account").id) }),
  );
  routes.get("/reminders/settings", async (c) =>
    c.json(await reminders.settings(c.get("account").id)),
  );
  routes.put("/reminders/settings", async (c) =>
    write(c, writes, save, { input: await body(c, save) }),
  );
  // Endpoints only: the keys stay on the server (US-MON-08).
  routes.get("/reminders/subscriptions", async (c) =>
    c.json({
      subscriptions: (await channels.subscriptions(c.get("account").id)).map((s) => ({
        endpoint: s.endpoint,
      })),
    }),
  );
  // The push subscription: its endpoint and the two keys of the browser (the operation's validator names them).
  routes.post("/reminders/subscriptions", async (c) =>
    write(c, writes, subscribe, {
      input: await body(c, ["endpoint", "p256dh", "auth"]),
      success: 201,
    }),
  );
  routes.delete("/reminders/subscriptions", async (c) =>
    write(c, writes, unsubscribe, { input: await body(c, unsubscribe) }),
  );
  // The fertilizing log (US-MON-09): `POST /fertilizing` and `GET /specimens/:id/fertilizing`.
  routes.route("/", fertilizingRoutes(pool, clock));
  return routes;
}
