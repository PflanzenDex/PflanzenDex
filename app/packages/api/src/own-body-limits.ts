import type { OwnBodyLimit } from "./kernel";

/**
 * The routes with an own body limit (NFR-12, issue 3423): the default limit of the kernel does not apply to them, and
 * each one refuses its larger body with its own limit before it parses it. Matched by method and exact path, so no
 * other route is exempted.
 * - `POST /specimens/import/preview` and `POST /specimens/import`: the CSV file travels in the body (US-BES-18,
 *   collection/bulk/import-routes.ts).
 * - `POST /specimens/:id/measurements/photo`: the photo up to the upload limit (US-WAC-06, care/care-routes.ts).
 * - `POST /specimens/:id/variegation-events/:eventId/photo`: the same limit (US-VAR-07, care/variegation).
 * - `POST /pokedex/seen`: the schema allows 5000 keys of 200 characters, which JSON writes as up to 6 MB (US-POK-12,
 *   pokedex/pokedex-routes.ts).
 * - `/mcp` and below: the AI interface limits each message by its class (ai/guard/message-size.ts).
 */
export const OWN_BODY_LIMITS: ReadonlyArray<OwnBodyLimit> = [
  { method: "POST", path: /^\/specimens\/import(\/preview)?$/ },
  { method: "POST", path: /^\/specimens\/[^/]+\/measurements\/photo$/ },
  { method: "POST", path: /^\/specimens\/[^/]+\/variegation-events\/[^/]+\/photo$/ },
  { method: "POST", path: /^\/pokedex\/seen$/ },
  { path: /^\/mcp(\/|$)/ },
];
