import { randomUUID } from "node:crypto";
import { migrate, openOwnerPool } from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ai, clientApp, web, WRITE, type ClientApp } from "./ai/drafts/client-writes-test-helpers";
import { IMAGE_TEXT_MAX } from "./ai/drafts/photo-input";
import { createApp } from "./app";

// NFR-12 (issue 3423): every POST route under /mcp has its own body limit, behind its sign-in check (ai/guard/
// message-size.ts, ai/mcp/mcp-routes.ts, ai/drafts, ai/discover, ai/tasks). A valid token needs an account and a
// connection of the AI client, so this runs on real PostgreSQL (`make db-up`).

const KIB = 1024;
const MIB = 1024 * 1024;
/** Above every limit of the MCP routes: the photo message (`IMAGE_TEXT_MAX` plus 1 MiB) and the text message (1 MiB). */
const OVER = IMAGE_TEXT_MAX + MIB + 1;
/** The POST routes under /mcp that read no body (claim and decline of a client task): no body limit applies to them. */
const READS_NO_BODY = new Set(["POST /mcp/tasks/:id/claim", "POST /mcp/tasks/:id/decline"]);
/** The routes are tried with two sends each, every body of about 8 MB: longer than the suite's 5 s default under load. */
const SLOW_TEST_MS = 60 * 1000;

const sub = `nfr12-mcp-${randomUUID()}`;
let pool: Pool;
let app: ClientApp;
let mcp: ReturnType<typeof createApp>;

beforeAll(async () => {
  pool = openOwnerPool();
  await migrate(pool);
  app = clientApp(pool);
  await app.call(web(sub), "GET", "/account");
  await app.allow(sub, "write");
  mcp = createApp(app.options);
});
afterAll(async () => {
  await pool.end();
});

/** The bytes as a stream (no Content-Length, as a chunked request arrives) or with a Content-Length. */
const bodyOf = (bytes: number, streamed: boolean) => {
  const data = new Uint8Array(bytes).fill(0x20);
  return streamed
    ? new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(data);
          controller.close();
        },
      })
    : data;
};

/** Sends `bytes` spaces to `path` with a valid token of the AI client and the headers of the MCP endpoint. */
function send(path: string, method: string, bytes: number, streamed: boolean): Promise<Response> {
  const init = {
    method,
    headers: {
      authorization: `Bearer ${ai(sub, WRITE)}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "idempotency-key": randomUUID(),
      ...(streamed ? {} : { "content-length": String(bytes) }),
    },
    body: bodyOf(bytes, streamed),
    ...(streamed ? { duplex: "half" } : {}),
  };
  return Promise.resolve(mcp.request(path, init as RequestInit));
}

describe("NFR-12 the POST routes under /mcp refuse a body above their own limit (issue 3423)", () => {
  it(
    "NFR-12 every POST route under /mcp answers 413 to an oversized body with a valid token, with a Content-Length and as a stream",
    async () => {
      const routes = mcp.routes.filter((r) => r.method === "POST" && r.path.startsWith("/mcp"));
      expect(routes.length).toBeGreaterThan(READS_NO_BODY.size);
      for (const route of routes) {
        const key = `POST ${route.path}`;
        if (READS_NO_BODY.has(key)) continue;
        const path = route.path.replace(/:[A-Za-z]+/g, () => randomUUID());
        for (const streamed of [false, true]) {
          const res = await send(path, "POST", OVER, streamed);
          expect(res.status, `${key} (streamed: ${streamed})`).toBe(413);
        }
      }
    },
    SLOW_TEST_MS,
  );

  it("NFR-12 POST /mcp takes a streamed body of 512 KiB: its own limit, not the 128 KiB default for bodies without a length", async () => {
    const res = await send("/mcp", "POST", 512 * KIB, true);
    expect(res.status).not.toBe(413);
  });
});

describe("NFR-12 the routes outside /mcp keep the default limit (issue 3423)", () => {
  it("NFR-12 a streamed body above 128 KiB to an AI route is refused before the sign-in check, without a token", async () => {
    const res = await Promise.resolve(
      mcp.request("/ai/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: bodyOf(128 * KIB + 1, true),
        duplex: "half",
      } as RequestInit),
    );
    expect(res.status).toBe(413);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("input.too_large");
  });
});
