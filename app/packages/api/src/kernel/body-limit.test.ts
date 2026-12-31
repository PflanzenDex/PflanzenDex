import { appError } from "@pflanzendex/core";
import { Hono } from "hono";
import type { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createApp, type AppOptions } from "../app";
import { OWN_BODY_LIMITS } from "../own-body-limits";
import { CHUNKED_BODY_LIMIT, REQUEST_BODY_LIMIT, requestBodyLimit } from "./body-limit";

// NFR-12 (issue 3423): a route reads a request body only up to its limit. Every route without an own limit refuses a
// larger body with 413 `input.too_large` before the sign-in check and before any parse. The routes with an own limit
// keep it (body-limit.ts lists them). A body that declares its length (Content-Length, no Transfer-Encoding) has the
// default limit, 1 MiB; a body that declares none (a stream, a chunked request) has the smaller chunked limit, 128 KiB,
// because it is buffered before the sign-in check. Each case sends the body with a Content-Length and as a stream.

const KIB = 1024;
const oversized = REQUEST_BODY_LIMIT + 1;
const oversizedChunked = CHUNKED_BODY_LIMIT + 1;
const MCP_HEADERS = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};
const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const uuid = () => randomUUID();

/** The bytes as a stream: no Content-Length, the way a chunked request arrives. */
const asStream = (bytes: Uint8Array) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });

/** Sends `bytes` spaces (valid JSON whitespace) to `path`; `streamed` sends them without a Content-Length. */
function send(
  app: Hono,
  method: string,
  path: string,
  bytes: number,
  streamed: boolean,
  headers: Record<string, string> = {},
): Promise<Response> {
  const data = new Uint8Array(bytes).fill(0x20);
  const init = streamed
    ? { method, headers, body: asStream(data), duplex: "half" }
    : { method, headers: { ...headers, "content-length": String(bytes) }, body: data };
  return Promise.resolve(app.request(path, init as RequestInit));
}

/** The status and the error code of an answer (`undefined` for a plain text answer). */
async function outcome(res: Response): Promise<{ status: number; code?: string | undefined }> {
  const text = await res.text();
  try {
    return {
      status: res.status,
      code: (JSON.parse(text) as { error?: { code?: string } }).error?.code,
    };
  } catch {
    return { status: res.status };
  }
}

const refused = { status: 413, code: "input.too_large" };

/** A probe app with the default limit and one route per case; the routes answer "ran" when they run. */
function probe(): Hono {
  const app = new Hono();
  app.use("*", requestBodyLimit({ own: OWN_BODY_LIMITS }));
  const routes = [
    "/probe",
    "/specimens/import",
    "/specimens/import/preview",
    "/specimens/:id/measurements/photo",
    "/pokedex/seen",
    "/mcp",
    "/mcp/drafts",
  ];
  for (const path of routes) {
    app.post(path, (c) => c.text("ran"));
    app.put(path, (c) => c.text("ran"));
  }
  return app;
}

describe("NFR-12 the default request body limit (issue 3423)", () => {
  it("NFR-12 a body above the limit with a Content-Length answers 413 input.too_large and the route does not run", async () => {
    const app = probe();
    const res = await send(app, "POST", "/probe", oversized, false);
    expect(await outcome(res)).toEqual(refused);
  });

  it("NFR-12 a streamed body above the limit without a Content-Length answers 413 input.too_large", async () => {
    const app = probe();
    const res = await send(app, "POST", "/probe", oversized, true);
    expect(await outcome(res)).toEqual(refused);
  });

  it("NFR-12 a streamed body above 128 KiB is refused, though it is below the default limit", async () => {
    const app = probe();
    expect(await outcome(await send(app, "POST", "/probe", oversizedChunked, true))).toEqual(
      refused,
    );
  });

  it("NFR-12 a body with a Content-Length between 128 KiB and 1 MiB passes, because it declares its length", async () => {
    const app = probe();
    const declared = 512 * KIB;
    expect(await outcome(await send(app, "POST", "/probe", declared, false))).toEqual({
      status: 200,
      code: undefined,
    });
  });

  it("NFR-12 a Transfer-Encoding with a small Content-Length gets the chunked limit, not the declared one", async () => {
    const app = probe();
    const res = await send(app, "POST", "/probe", oversizedChunked, true, {
      "transfer-encoding": "chunked",
      "content-length": "1024",
    });
    expect(await outcome(res)).toEqual(refused);
  });

  it("NFR-12 the 413 answer carries the German text of the code", async () => {
    const app = probe();
    const res = await send(app, "POST", "/probe", oversized, false);
    const body = (await res.json()) as { error: { text: string } };
    expect(body.error.text).toBe(appError("input.too_large").text);
  });

  it("NFR-12 a body of exactly the limit passes: 1 MiB with a Content-Length, 128 KiB as a stream", async () => {
    const app = probe();
    expect(await outcome(await send(app, "POST", "/probe", REQUEST_BODY_LIMIT, false))).toEqual({
      status: 200,
      code: undefined,
    });
    expect(await outcome(await send(app, "POST", "/probe", CHUNKED_BODY_LIMIT, true))).toEqual({
      status: 200,
      code: undefined,
    });
  });

  it("NFR-12 a body above the limit is refused for every write method of a route without an own limit", async () => {
    const app = probe();
    expect(await outcome(await send(app, "PUT", "/probe", oversized, false))).toEqual(refused);
  });

  it("NFR-12 the routes with an own limit are not limited by the default", async () => {
    const app = probe();
    for (const [method, path] of [
      ["POST", "/specimens/import"],
      ["POST", "/specimens/import/preview"],
      ["POST", `/specimens/${uuid()}/measurements/photo`],
      ["POST", "/pokedex/seen"],
      ["POST", "/mcp"],
      ["POST", "/mcp/drafts"],
      ["PUT", "/mcp"],
    ] as const) {
      const got = await outcome(await send(app, method, path, oversized, true));
      expect(got, `${method} ${path}`).toEqual({ status: 200, code: undefined });
    }
  });

  it("NFR-12 the exemptions match the exact paths and methods only", async () => {
    const app = probe();
    for (const [method, path] of [
      ["POST", "/specimens/import/preview/more"],
      ["POST", "/specimens/import/other"],
      ["POST", `/specimens/${uuid()}/measurements/photo/more`],
      ["POST", "/pokedex/seen/more"],
      ["PUT", "/pokedex/seen"],
      ["POST", "/mcpx"],
    ] as const) {
      const got = await outcome(await send(app, method, path, oversized, false));
      expect(got, `${method} ${path}`).toEqual(refused);
    }
  });
});

// The whole app: every write route of the app without an own limit refuses an oversized body, also a protected route
// before its sign-in check, and a public route. The database is not reachable here: a refused body must never ask it.
const unreachablePool = new Proxy(
  {},
  {
    get() {
      throw new Error("NFR-12: the database was asked before the body was refused");
    },
  },
) as unknown as Pool;
const reviewer: NonNullable<AppOptions["reviewer"]> = async (token) =>
  token.startsWith("valid:")
    ? { sub: token.slice(6), email: "guard@example.test", name: "Test", email_verified: true }
    : null;

// With the AI interface, so the MCP routes are walked too. No request here carries a token, so the verifier is never asked.
const aiOptions: NonNullable<AppOptions["ai"]> = {
  verifier: async () => null,
  resource: "https://pflanzendex.example/mcp",
  issuer: "https://login.example/realms/p",
};

describe("NFR-12 the request body limit of the app (issue 3423)", () => {
  const app = createApp({ reviewer, pool: unreachablePool, ai: aiOptions });

  it("NFR-12 a protected route refuses an oversized body before the sign-in check, with or without a token", async () => {
    expect(await outcome(await send(app, "POST", "/species", oversized, true))).toEqual(refused);
    expect(
      await outcome(
        await send(app, "POST", "/species", oversized, false, {
          authorization: "Bearer valid:guard",
        }),
      ),
    ).toEqual(refused);
  });

  it("NFR-12 a public route refuses an oversized body before it parses it", async () => {
    expect(
      await outcome(await send(app, "POST", "/registration/invitation", oversized, true)),
    ).toEqual(refused);
  });

  it("NFR-12 every POST, PUT, PATCH and DELETE route refuses an oversized body, except the routes with an own limit", async () => {
    const exempt = new Set<string>();
    const mcp = new Set<string>();
    const checked = new Set<string>();
    for (const route of app.routes) {
      if (!WRITES.has(route.method)) continue; // middleware entries (method ALL) are not routes of their own
      const key = `${route.method} ${route.path}`;
      if (checked.has(key)) continue;
      checked.add(key);
      const path = route.path.replace(/:[A-Za-z]+/g, () => uuid());
      if (route.path.startsWith("/mcp")) {
        // Their own limits run behind the sign-in check, so without a token they answer 401 (405 for the other methods)
        // before they read the body. own-body-limits.test.ts proves each one refuses an oversized body with a valid token.
        mcp.add(key);
        const got = await outcome(
          await send(app, route.method, path, oversized, true, MCP_HEADERS),
        );
        expect(got.status, `${key} without a token`).toBe(route.method === "POST" ? 401 : 405);
        continue;
      }
      if (OWN_LIMIT.has(key)) {
        exempt.add(key);
        continue;
      }
      for (const streamed of [false, true]) {
        const got = await outcome(await send(app, route.method, path, oversized, streamed));
        expect(got, `${key} (streamed: ${streamed})`).toEqual(refused);
      }
    }
    // A new route with an own limit is added here and in body-limit.ts on purpose, never by accident.
    expect([...exempt].sort()).toEqual([...OWN_LIMIT].sort());
    expect([...mcp]).toEqual(expect.arrayContaining(["POST /mcp", "POST /mcp/drafts"]));
    expect(checked.size).toBeGreaterThan(OWN_LIMIT.size);
  });
});

/** The write routes with an own limit, as the app registers them (body-limit.ts). */
const OWN_LIMIT = new Set([
  "POST /specimens/import/preview",
  "POST /specimens/import",
  "POST /specimens/:id/measurements/photo",
  "POST /specimens/:id/variegation-events/:eventId/photo",
  "POST /pokedex/seen",
]);
