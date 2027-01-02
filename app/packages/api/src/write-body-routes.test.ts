import { randomUUID } from "node:crypto";
import { appError, failed, InMemoryObjectStore } from "@pflanzendex/core";
import { createFileDatabase, migrate, openPool } from "@pflanzendex/db";
import type { Hono } from "hono";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, type AppOptions } from "./app";
import { demoOptions } from "./demo-data";

// US-QS-32 (P-03, P-10): every write route refuses a body field it does not know with 400 `input.invalid` naming the field,
// before any write. This walks every non-GET route the app registers (all features on, the demo and the AI client too) and
// sends it a request with a key and one unknown field whose value is recognisable: the answer must name the field, must not
// repeat the value, and must leave the repeat guard untouched (nothing was written). A new write route is covered by itself.
// The app runs in a database of its own.

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

/**
 * Non-GET routes the walk does not send a body to, each with its reason. A route is listed only when it takes no JSON body
 * at all (a raw upload or a file), and the reason says how it is checked instead. Every entry must still be a route.
 */
const EXCEPTIONS: Record<string, string> = {
  "POST /mcp":
    "JSON-RPC transport: the envelope is not a write body; each tool checks its own arguments against its schema, which declares additionalProperties: false (ai/mcp/tools, US-QS-32)",
  "PUT /mcp": "answers 405 and writes nothing (ai/mcp/mcp-routes.ts)",
  "PATCH /mcp": "answers 405 and writes nothing (ai/mcp/mcp-routes.ts)",
  "DELETE /mcp": "answers 405 and writes nothing (ai/mcp/mcp-routes.ts)",
  "POST /specimens/import/preview":
    "a read whose file travels in the body: it answers every row and writes nothing, the write is POST /specimens/import (collection/bulk/import-routes.ts)",
  "POST /specimens/:id/measurements/photo":
    "a raw upload: the body is the photo's bytes, not JSON (care/care-routes.ts uploadOf, photoGate, the upload limit; the photo pipeline checks it, US-WAC-06)",
  "POST /specimens/:id/variegation-events/:eventId/photo":
    "a raw upload: the body is the photo's bytes, not JSON (care/variegation/variegation-routes.ts uploadOf, the same limit; US-VAR-07)",
};

const UNKNOWN_FIELD = "zzUnknownField";
const UNKNOWN_VALUE = "zz-value-7431";
const RESOURCE = "https://pflanzendex.example/mcp";
// The external sources of a wish image: the walk never gets past the body check to use them.
const unreachable = { get: async () => failed(appError("source.unavailable")) } as never;

/**
 * The keeper's web token and the token of the keeper's AI client (its right starts at "drafts", the lower of both). Each
 * route gets its own keeper: one route's change (a deletion, a sign-out) must not break the next one's account.
 */
function identityFor(): { keeper: string; client: string } {
  const sub = `wb-${randomUUID()}`;
  return {
    keeper: `valid:${sub}`,
    client: `ai|${sub}|https://claude.ai/oauth/mcp-oauth-client-metadata|pflanzen:write`,
  };
}

const reviewer: TokenVerifier = async (token) =>
  token.startsWith("valid:")
    ? {
        sub: token.slice(6),
        email: `${token.slice(6)}@example.test`,
        name: "T",
        email_verified: true,
      }
    : null;
const aiVerifier: TokenVerifier = async (token) => {
  const [kind, sub, azp, scope] = token.split("|");
  return kind === "ai"
    ? {
        sub,
        email: `${sub}@example.test`,
        name: "T",
        email_verified: true,
        azp,
        scope: scope?.replace(/\+/g, " "),
      }
    : null;
};

let database: Awaited<ReturnType<typeof createFileDatabase>> | undefined;
let pool: Pool;
let app: Hono;
let routes: string[] = [];

/** `METHOD /path` of every non-GET route, once each; middleware (`ALL`) and the read methods are no routes to walk. */
function writeRoutesOf(hono: Hono): string[] {
  const rows = hono.routes.filter((r) => !["ALL", "GET", "HEAD", "OPTIONS"].includes(r.method));
  return [...new Set(rows.map((r) => `${r.method} ${r.path}`))].sort();
}

interface AnswerBody {
  error?: { code?: unknown; details?: { field?: unknown }[] };
}

/** The answer's JSON body, or an empty one when the answer is not JSON. */
function parseAnswer(text: string): AnswerBody {
  try {
    return JSON.parse(text) as AnswerBody;
  } catch {
    return {};
  }
}

/** The answer's status, stable error code and the listed field names. */
async function answerOf(res: Response) {
  const text = await res.text();
  const parsed = parseAnswer(text);
  const code = parsed.error?.code;
  const fields = (parsed.error?.details ?? []).map((d) => d.field);
  return {
    status: res.status,
    code: typeof code === "string" ? code : undefined,
    fields,
    text,
  };
}

/** The route called with a key and one unknown field: random ids for its path params, the token it needs. */
async function answerWithUnknownField(route: string) {
  const [method = "", template = ""] = route.split(" ");
  const path = template.replace(/:\w+/g, () => randomUUID());
  const who = identityFor();
  const token = path.startsWith("/mcp") ? who.client : who.keeper;
  const res = await app.request(path, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      "idempotency-key": randomUUID(),
    },
    body: JSON.stringify({ [UNKNOWN_FIELD]: UNKNOWN_VALUE }),
  });
  return answerOf(res);
}

/** The number of repeat-guard rows: a write that ran stored one, so an unchanged count shows that nothing was written. */
async function guardRows(): Promise<number> {
  const result = await pool.query<{ n: number }>("select count(*)::int as n from idempotency");
  return result.rows[0]?.n ?? -1;
}

beforeAll(async () => {
  database = await createFileDatabase("pflanzendex_wb");
  pool = openPool(database.ownerUrl);
  await migrate(pool);
  const media = { store: new InMemoryObjectStore(), processor: {} as never };
  app = createApp({
    reviewer,
    pool,
    ai: { verifier: aiVerifier, resource: RESOURCE, issuer: "https://login.example/realms/p" },
    media,
    wishImage: { sources: unreachable, download: unreachable },
    demo: await demoOptions(pool, media),
  });
  routes = writeRoutesOf(app);
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await database?.drop();
});

describe("US-QS-32 every write route refuses an unknown body field", () => {
  it("US-QS-32 every non-GET route, apart from the named exceptions, answers 400 input.invalid naming the field", async () => {
    const walked = routes.filter((r) => !(r in EXCEPTIONS));
    const failures: string[] = [];
    for (const route of walked) {
      const answer = await answerWithUnknownField(route);
      const named = answer.fields.includes(UNKNOWN_FIELD);
      if (answer.status !== 400 || answer.code !== "input.invalid" || !named)
        failures.push(
          `${route} answers ${answer.status} ${answer.code ?? "(no error code)"} naming ${JSON.stringify(answer.fields)}`,
        );
      else if (answer.text.includes(UNKNOWN_VALUE))
        failures.push(`${route} repeats the value of the unknown field`);
    }
    expect(
      failures,
      "these routes do not refuse the unknown field: read the body with body(c, known) of the route's operation, or name the route in EXCEPTIONS with its reason",
    ).toEqual([]);
  }, 120_000);

  it("US-QS-32 the refused walk writes nothing: no repeat-guard row is stored", async () => {
    const before = await guardRows();
    for (const route of routes.filter((r) => !(r in EXCEPTIONS)))
      await answerWithUnknownField(route);
    expect(await guardRows()).toBe(before);
  }, 120_000);

  it("US-QS-32 the walk covers the AI client's write routes and the demo route", () => {
    expect(routes.filter((r) => !(r in EXCEPTIONS))).toEqual(
      expect.arrayContaining([
        "POST /mcp/drafts",
        "POST /mcp/discover/decisions",
        "POST /mcp/tasks/:id/claim",
        "POST /mcp/tasks/:id/decline",
        "POST /specimens",
        "POST /wishes",
        "POST /demo/session",
      ]),
    );
  });

  it("US-QS-32 every named exception is still a route of the app, with a reason", () => {
    expect(Object.keys(EXCEPTIONS).filter((r) => !routes.includes(r))).toEqual([]);
    expect(Object.entries(EXCEPTIONS).filter(([, why]) => why.trim() === "")).toEqual([]);
  });
});
