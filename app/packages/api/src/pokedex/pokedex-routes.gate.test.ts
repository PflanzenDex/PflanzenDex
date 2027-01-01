import { Hono } from "hono";
import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { createUploadGate, type AuthEnv, type UploadGate } from "../kernel";
import { pokedexRoutes } from "./pokedex-routes";

// NFR-12 (issue 3459): the seen body holds its weight in the upload gate while the handler reads it. The routes are built
// without a database: a refused or still-reading request never reaches it.
const MIB = 1024 * 1024;
const encoder = new TextEncoder();
const account = { id: "acc-seen-gate" } as AuthEnv["Variables"]["account"];

function appWith(gate: UploadGate): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>();
  app.use("*", async (c, next) => {
    c.set("account", account);
    await next();
  });
  app.route("/", pokedexRoutes({} as Pool, { gate }));
  return app;
}

/** A body that sends its first bytes and then waits until `finish` closes it. */
function stalledBody(): { body: ReadableStream<Uint8Array>; finish: () => void } {
  let close: () => void = () => undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('{"species":"'));
      close = () => {
        controller.enqueue(encoder.encode('x"}'));
        controller.close();
      };
    },
  });
  return { body, finish: () => close() };
}

async function untilHeld(gate: UploadGate): Promise<void> {
  for (let i = 0; i < 200 && gate.held() === 0; i += 1) {
    await new Promise((r) => setTimeout(r, 5));
  }
}

function post(declared: number, body: string | ReadableStream<Uint8Array>): Request {
  return new Request("http://test.local/pokedex/seen", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(declared) },
    body,
    duplex: "half",
  } as RequestInit);
}

describe("the seen body in the upload gate (NFR-12, issue 3459)", () => {
  it("NFR-12: a seen body above 1 MiB holds 5.6 times its declared length while it is read", async () => {
    const gate = createUploadGate({ budget: 120 * MIB, accountShare: 45 * MIB, waitMs: 40 });
    const app = appWith(gate);
    const declared = 2 * MIB;
    const { body, finish } = stalledBody();
    const pending = Promise.resolve(app.request(post(declared, body)));
    await untilHeld(gate);
    expect(gate.held()).toBeCloseTo(5.6 * declared, 0);
    finish();
    await pending.catch(() => undefined);
    expect(gate.held()).toBe(0);
  });

  it("NFR-12: a full gate answers 429 with Retry-After before the handler reads the seen body", async () => {
    const gate = createUploadGate({ budget: 100 * MIB, accountShare: 45 * MIB, waitMs: 40 });
    const holder = await gate.admit("acc-other", 100 * MIB);
    expect(holder.admitted).toBe(true);
    const app = appWith(gate);
    const res = await app.request(post(2 * MIB, "{}"));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).not.toBeNull();
    const answer = (await res.json()) as { error: { code: string } };
    expect(answer.error.code).toBe("request.rate_limited");
    expect(gate.heldBy(account.id)).toBe(0);
    if (holder.admitted) holder.release();
  });
});
