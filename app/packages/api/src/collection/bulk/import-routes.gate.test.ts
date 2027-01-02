import { Hono } from "hono";
import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { failureAnswer } from "../../failure-answer";
import { createUploadGate, type AuthEnv, type UploadGate } from "../../kernel";
import { importRoutes } from "./import-routes";

// NFR-12 (issue 3459): the import bodies hold their weight in the upload gate while the handler reads them. The routes
// are built without a database: a refused or still-reading request never reaches it, and the schema answers an invalid
// body before any query.
const MIB = 1024 * 1024;
const encoder = new TextEncoder();
const account = { id: "acc-import-gate" } as AuthEnv["Variables"]["account"];

function appWith(gate: UploadGate): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>();
  app.use("*", async (c, next) => {
    c.set("account", account);
    await next();
  });
  app.route("/", importRoutes({} as Pool, { gate }));
  // The production error mapping (app.ts), so an unknown field answers 400 input.invalid here too (US-QS-32).
  app.onError((error, c) => failureAnswer(error, c));
  return app;
}

/** A body that sends its first bytes and then waits: the handler stays inside the read until `finish` closes it. */
function stalledBody(): { body: ReadableStream<Uint8Array>; finish: () => void } {
  let close: () => void = () => undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('{"file":"'));
      close = () => {
        controller.enqueue(encoder.encode('x"}'));
        controller.close();
      };
    },
  });
  return { body, finish: () => close() };
}

/** Waits until the gate holds bytes, so the handler is known to run (or to read) before the test goes on. */
async function untilHeld(gate: UploadGate): Promise<void> {
  for (let i = 0; i < 200 && gate.held() === 0; i += 1) {
    await new Promise((r) => setTimeout(r, 5));
  }
}

function post(path: string, declared: number, body: string | ReadableStream<Uint8Array>): Request {
  return new Request(`http://test.local${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(declared) },
    body,
    duplex: "half",
  } as RequestInit);
}

describe("import bodies in the upload gate (NFR-12, issue 3459)", () => {
  it("NFR-12: a preview body above 1 MiB holds 5.6 times its declared length while it is read", async () => {
    const gate = createUploadGate({ budget: 120 * MIB, accountShare: 45 * MIB, waitMs: 40 });
    const app = appWith(gate);
    const declared = 2 * MIB;
    const { body, finish } = stalledBody();
    const pending = app.request(post("/specimens/import/preview", declared, body));
    await untilHeld(gate);
    expect(gate.held()).toBeCloseTo(5.6 * declared, 0);
    finish();
    const res = await pending;
    // The body is valid JSON without the fields of a preview: `file` is no field of it, so the answer is 400 before any query,
    // and the gate is free.
    expect(res.status).toBe(400);
    expect(gate.held()).toBe(0);
  });

  it("NFR-12: the confirmation holds 5.6 times its declared length while the body is read", async () => {
    const gate = createUploadGate({ budget: 120 * MIB, accountShare: 45 * MIB, waitMs: 40 });
    const app = appWith(gate);
    const declared = 8 * MIB;
    const { body, finish } = stalledBody();
    const pending = Promise.resolve(app.request(post("/specimens/import", declared, body)));
    await untilHeld(gate);
    expect(gate.held()).toBeCloseTo(5.6 * declared, 0);
    // A confirmation of the largest size reserves 44.8 MiB, within the 45 MiB account share.
    expect(gate.heldBy(account.id)).toBeLessThanOrEqual(45 * MIB);
    finish();
    await pending.catch(() => undefined);
    expect(gate.held()).toBe(0);
  });

  it("NFR-12: a full gate answers 429 with Retry-After before the handler reads the preview body", async () => {
    const gate = createUploadGate({ budget: 100 * MIB, accountShare: 45 * MIB, waitMs: 40 });
    const holder = await gate.admit("acc-other", 100 * MIB);
    expect(holder.admitted).toBe(true);
    const app = appWith(gate);
    const declared = 2 * MIB;
    const res = await app.request(post("/specimens/import/preview", declared, "{}"));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).not.toBeNull();
    const answer = (await res.json()) as { error: { code: string } };
    expect(answer.error.code).toBe("request.rate_limited");
    expect(gate.heldBy(account.id)).toBe(0);
    if (holder.admitted) holder.release();
  });

  it("NFR-12: a small preview body passes a full gate: up to 1 MiB reserves nothing", async () => {
    const gate = createUploadGate({ budget: 100 * MIB, accountShare: 45 * MIB, waitMs: 40 });
    const holder = await gate.admit("acc-other", 100 * MIB);
    expect(holder.admitted).toBe(true);
    const app = appWith(gate);
    const res = await app.request(post("/specimens/import/preview", 2, "{}"));
    expect(res.status).toBe(400);
    expect(gate.heldBy(account.id)).toBe(0);
    if (holder.admitted) holder.release();
  });
});
