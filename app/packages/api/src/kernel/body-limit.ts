import { appError } from "@pflanzendex/core";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { errorBody, statusFor } from "./error-http";

/**
 * The largest request body of a route without an own limit (NFR-12, issue 3423). Starting value, measured on
 * 2026-12-31: the largest body of these routes that the core schemas allow is 120,609 bytes, even when every character
 * is a six-byte JSON escape (achievements seen: 200 ids of 100 characters), so 1 MiB leaves 8.7 times that room.
 * The routes with a legitimately larger body have an own limit (below).
 */
export const REQUEST_BODY_LIMIT = 1024 * 1024;

/**
 * The routes with an own limit, matched by method and exact path (no prefix match, so no other route is exempted):
 * - `POST /specimens/import/preview` and `POST /specimens/import`: the CSV file travels in the body (US-BES-18,
 *   collection/bulk/import-routes.ts).
 * - `POST /specimens/:id/measurements/photo`: the photo up to the upload limit (US-WAC-06, care/care-routes.ts).
 * - `POST /pokedex/seen`: the schema allows 5000 keys of 200 characters, which JSON writes as up to 6 MB (US-POK-12,
 *   pokedex/pokedex-routes.ts).
 * - `/mcp` and below: the AI interface limits each message by its class (ai/guard/message-size.ts).
 */
const OWN_LIMIT: ReadonlyArray<{ method?: string; path: RegExp }> = [
  { method: "POST", path: /^\/specimens\/import(\/preview)?$/ },
  { method: "POST", path: /^\/specimens\/[^/]+\/measurements\/photo$/ },
  { method: "POST", path: /^\/pokedex\/seen$/ },
  { path: /^\/mcp(\/|$)/ },
];

/** Whether the route has an own limit, so the default does not apply to it. */
const hasOwnLimit = (method: string, path: string): boolean =>
  OWN_LIMIT.some(
    (own) => (own.method === undefined || own.method === method) && own.path.test(path),
  );

/** The answer to a body above the limit: 413 `input.too_large` with its German text. */
const tooLarge = (c: Context) => {
  const failure = appError("input.too_large");
  return c.json(errorBody(failure), statusFor(failure));
};

/**
 * Refuses a request body above `maxSize` before any route reads it (NFR-12, issue 3423), for every route without an own
 * limit. A Content-Length above the limit is refused without reading the body; a chunked body is counted as it arrives
 * (`hono/body-limit`). Registered once for the whole app, before the health routes and the sign-in guard, so a refused
 * body never reaches a parse, the sign-in check or the database.
 */
export function requestBodyLimit(maxSize: number = REQUEST_BODY_LIMIT): MiddlewareHandler {
  const limit = bodyLimit({ maxSize, onError: tooLarge });
  return (c, next) => (hasOwnLimit(c.req.method, c.req.path) ? next() : limit(c, next));
}
