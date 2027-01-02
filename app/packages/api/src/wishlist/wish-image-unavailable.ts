import { appError } from "@pflanzendex/core";
import type { Hono } from "hono";
import { body, errorBody, type AuthEnv } from "../kernel";

/** HTTP 502: the media storage is not configured (the image routes answer with `media.storage_unavailable`). */
const STORAGE_UNAVAILABLE = 502;

/** Without storage or sources the image routes answer 502 `media.storage_unavailable` (the rest of the app is unaffected). */
export function addNoImageRoutes(routes: Hono<AuthEnv>): void {
  const unavailable = (c: { json: (b: unknown, s: typeof STORAGE_UNAVAILABLE) => Response }) =>
    c.json(errorBody(appError("media.storage_unavailable")), STORAGE_UNAVAILABLE);
  // A body field is refused here too, before the answer (US-QS-32): every write checks its body.
  routes.post("/wishes/:id/image", async (c) => {
    await body(c, []);
    return unavailable(c);
  });
  routes.get("/wishes/:id/image", unavailable);
}
