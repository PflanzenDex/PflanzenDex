import { appError } from "@pflanzendex/core";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { errorBody, statusFor } from "./error-http";

/**
 * The largest request body of a route without an own limit, when the request declares its length (NFR-12, issue 3423).
 * Starting value, measured on 2026-12-31: the largest body of these routes that the core schemas allow is 120,609 bytes,
 * even when every character is a six-byte JSON escape (achievements seen: 200 ids of 100 characters), so 1 MiB leaves 8.7
 * times that room. The routes with a legitimately larger body have an own limit, listed by the app (`own-body-limits.ts`).
 */
export const REQUEST_BODY_LIMIT = 1024 * 1024;

/**
 * The largest request body of a route without an own limit, when the request declares no length: no Content-Length, or a
 * Transfer-Encoding (NFR-12, issue 3423). Such a body is buffered as it arrives, before the sign-in check runs, so its
 * limit is smaller: 128 KiB, above the largest default body measured on 2026-12-31 (120,609 bytes, see
 * `REQUEST_BODY_LIMIT`). Starting value; a route that needs more has an own limit.
 */
export const CHUNKED_BODY_LIMIT = 128 * 1024;

/** A route with an own body limit, matched by its method (any method when absent) and its exact path. */
export type OwnBodyLimit = { method?: string; path: RegExp };

/** Whether the route has an own limit, so the default does not apply to it. */
const hasOwnLimit = (own: ReadonlyArray<OwnBodyLimit>, method: string, path: string): boolean =>
  own.some((o) => (o.method === undefined || o.method === method) && o.path.test(path));

/** Whether the request declares its length: a Content-Length and no Transfer-Encoding, as `hono/body-limit` reads it. */
const declaresLength = (c: Context): boolean =>
  c.req.raw.headers.has("content-length") && !c.req.raw.headers.has("transfer-encoding");

/** The answer to a body above the limit: 413 `input.too_large` with its German text. */
const tooLarge = (c: Context) => {
  const failure = appError("input.too_large");
  return c.json(errorBody(failure), statusFor(failure));
};

/**
 * Refuses a request body above its limit before any route reads it (NFR-12, issue 3423), for every route without an own
 * limit (`own`). A declared length above `maxSize` is refused without reading the body. A body that declares no length
 * is counted as it arrives against `CHUNKED_BODY_LIMIT` (or `maxSize`, when that is smaller). Registered once for the
 * whole app, before the health routes and the sign-in guard, so a refused body never reaches a parse, the sign-in check or
 * the database.
 */
export function requestBodyLimit({
  own = [],
  maxSize = REQUEST_BODY_LIMIT,
}: { own?: ReadonlyArray<OwnBodyLimit>; maxSize?: number } = {}): MiddlewareHandler {
  const declared = bodyLimit({ maxSize, onError: tooLarge });
  const chunked = bodyLimit({ maxSize: Math.min(CHUNKED_BODY_LIMIT, maxSize), onError: tooLarge });
  return (c, next) => {
    if (hasOwnLimit(own, c.req.method, c.req.path)) return next();
    return (declaresLength(c) ? declared : chunked)(c, next);
  };
}
