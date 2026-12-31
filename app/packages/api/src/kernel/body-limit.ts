import { appError } from "@pflanzendex/core";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { errorBody, statusFor } from "./error-http";

/**
 * The largest request body of a route without an own limit (NFR-12, issue 3423). Starting value, measured on
 * 2026-12-31: the largest body of these routes that the core schemas allow is 120,609 bytes, even when every character
 * is a six-byte JSON escape (achievements seen: 200 ids of 100 characters), so 1 MiB leaves 8.7 times that room.
 * The routes with a legitimately larger body have an own limit, listed by the app (`own-body-limits.ts`).
 */
export const REQUEST_BODY_LIMIT = 1024 * 1024;

/** A route with an own body limit, matched by its method (any method when absent) and its exact path. */
export type OwnBodyLimit = { method?: string; path: RegExp };

/** Whether the route has an own limit, so the default does not apply to it. */
const hasOwnLimit = (own: ReadonlyArray<OwnBodyLimit>, method: string, path: string): boolean =>
  own.some((o) => (o.method === undefined || o.method === method) && o.path.test(path));

/** The answer to a body above the limit: 413 `input.too_large` with its German text. */
const tooLarge = (c: Context) => {
  const failure = appError("input.too_large");
  return c.json(errorBody(failure), statusFor(failure));
};

/**
 * Refuses a request body above `maxSize` before any route reads it (NFR-12, issue 3423), for every route without an own
 * limit (`own`). A Content-Length above the limit is refused without reading the body; a chunked body is counted as it
 * arrives (`hono/body-limit`). Registered once for the whole app, before the health routes and the sign-in guard, so a
 * refused body never reaches a parse, the sign-in check or the database.
 */
export function requestBodyLimit({
  own = [],
  maxSize = REQUEST_BODY_LIMIT,
}: { own?: ReadonlyArray<OwnBodyLimit>; maxSize?: number } = {}): MiddlewareHandler {
  const limit = bodyLimit({ maxSize, onError: tooLarge });
  return (c, next) => (hasOwnLimit(own, c.req.method, c.req.path) ? next() : limit(c, next));
}
