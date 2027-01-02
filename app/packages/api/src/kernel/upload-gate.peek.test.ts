import type { AccountData } from "@pflanzendex/core";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { AuthEnv } from "./auth-env";
import type { DeadlineLimits } from "./body-deadline";
import { uploadGate } from "./upload-gate";
import { createUploadGate, UPLOAD_RETRY_AFTER_SECONDS, type UploadGate } from "./upload-queue";

// Budget 100, waits of 40 ms. The peek limit is 4 bytes here, so a body of 9 bytes is longer than its head.
const gate = () => createUploadGate({ budget: 100, accountShare: 100, waitMs: 40 });
const deadline = { idleMs: 20, totalMs: 10_000, largeTotalMs: 10_000 };

/** A body of `n` chunks of 3 bytes, sent without a length. */
const chunks = (n: number) => {
  let left = n;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (left === 0) c.close();
      else {
        left -= 1;
        c.enqueue(new Uint8Array([1, 2, 3]));
      }
    },
  });
};

/** A body that never sends a byte. */
const silent = () =>
  new ReadableStream<Uint8Array>({ pull: () => new Promise<void>(() => undefined) });

/** A body that sends one byte every `gap` ms and never ends. */
const trickle = (gap: number) =>
  new ReadableStream<Uint8Array>({
    async pull(c) {
      await new Promise((done) => setTimeout(done, gap));
      c.enqueue(new Uint8Array([1]));
    },
  });

const post = (body: ReadableStream<Uint8Array>) =>
  new Request("http://test/mcp", { method: "POST", body, duplex: "half" } as RequestInit);

/** An app like /mcp: a body up to `peek` bytes reserves nothing; a longer body reserves `weight`. */
function app(
  g: UploadGate,
  weight: number,
  peek: number,
  limits: Partial<DeadlineLimits> = deadline,
) {
  const routes = new Hono<AuthEnv>();
  routes.use("*", async (c, next) => {
    c.set("account", { id: "a", data: {} as AccountData });
    await next();
  });
  routes.post(
    "/mcp",
    uploadGate(() => weight, { gate: g, peek, deadline: limits }),
    async (c) => {
      const held = g.held();
      const bytes = await c.req.arrayBuffer();
      return c.json({ held, size: bytes.byteLength });
    },
  );
  return routes;
}

describe("NFR-12 a message of unknown length reserves only when it is longer than its 1 MiB head", () => {
  it("NFR-12 a chunked message that ends within the head reserves nothing and reaches the handler whole", async () => {
    const g = gate();
    const res = await app(g, 60, 1024).request(post(chunks(2)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ held: 0, size: 6 });
    expect(g.held()).toBe(0);
  });

  it("NFR-12 a chunked message longer than the head holds its worst case while the handler runs, and the handler reads every byte", async () => {
    const g = gate();
    const res = await app(g, 60, 4).request(post(chunks(3)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ held: 60, size: 9 });
    expect(g.held()).toBe(0);
  });

  it("NFR-12 a longer message reads its head, then waits for the budget with nothing reserved, and is refused 429 when the budget stays full", async () => {
    const g = gate();
    const holder = await g.admit("holder", 90);
    expect(holder.admitted).toBe(true);
    const res = await app(g, 60, 4).request(post(chunks(3)));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String(UPLOAD_RETRY_AFTER_SECONDS));
    expect(g.held()).toBe(90);
    if (holder.admitted) holder.release();
    expect(g.held()).toBe(0);
  });

  it("NFR-12 a stalled chunked request that sends no byte is refused 429 and reserves nothing", async () => {
    const g = gate();
    const res = await app(g, 60, 1024).request(post(silent()));
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: { code: "request.rate_limited" } });
    expect(g.held()).toBe(0);
  });

  it("NFR-12 a head that trickles past the 30 s head limit is refused at that limit, and reserves nothing", async () => {
    const g = gate();
    const started = Date.now();
    const limits = { idleMs: 50, totalMs: 10_000, largeTotalMs: 10_000, headTotalMs: 60 };
    const res = await app(g, 60, 1024, limits).request(post(trickle(5)));
    expect(res.status).toBe(429);
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(g.held()).toBe(0);
  });
});
