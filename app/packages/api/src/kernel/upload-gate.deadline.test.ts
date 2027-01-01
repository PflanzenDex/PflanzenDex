import type { AccountData } from "@pflanzendex/core";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { AuthEnv } from "./auth-env";
import type { DeadlineLimits } from "./body-deadline";
import { uploadGate } from "./upload-gate";
import { createUploadGate, UPLOAD_RETRY_AFTER_SECONDS, type UploadGate } from "./upload-queue";

// Budget 100, one account at most 40: a weight of 30 is a normal reservation, 60 a large one.
const gate = () => createUploadGate({ budget: 100, accountShare: 40, waitMs: 40 });

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** A body that never sends a byte. */
const silent = () =>
  new ReadableStream<Uint8Array>({ pull: () => new Promise<void>(() => undefined) });

/** A body that sends one byte every `gap` ms and never ends. */
const trickle = (gap: number) => {
  let open = true;
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      await sleep(gap);
      if (open) c.enqueue(new Uint8Array([1]));
    },
    cancel() {
      open = false;
    },
  });
};

const post = (path: string, body: ReadableStream<Uint8Array>) =>
  new Request(`http://test${path}`, { method: "POST", body, duplex: "half" } as RequestInit);

/** An app whose photo-like routes hold `weight` bytes with the given deadlines; `seen` records the held bytes. */
function app(
  g: UploadGate,
  weight: number,
  deadline: Partial<DeadlineLimits>,
  seen: number[] = [],
) {
  const routes = new Hono<AuthEnv>();
  routes.use("*", async (c, next) => {
    c.set("account", { id: "a", data: {} as AccountData });
    await next();
  });
  routes.post(
    "/up",
    uploadGate(() => weight, { gate: g, deadline }),
    async (c) => {
      const bytes = await c.req.arrayBuffer();
      return c.json({ size: bytes.byteLength });
    },
  );
  routes.post(
    "/swallow",
    uploadGate(() => weight, { gate: g, deadline }),
    async (c) => {
      try {
        await c.req.arrayBuffer();
      } catch {
        return c.text("read failed");
      }
      return c.text("ok");
    },
  );
  routes.post(
    "/stall",
    uploadGate(() => weight, { gate: g, deadline }),
    async (c) => {
      await sleep(80);
      seen.push(g.held());
      return c.text("done");
    },
  );
  return routes;
}

const stalled = { idleMs: 20, totalMs: 10_000, largeTotalMs: 10_000 };

describe("NFR-12 a held body that stalls or trickles gives its bytes back and is refused", () => {
  it("NFR-12 a body that never sends a byte is refused 429 request.rate_limited and holds nothing afterwards", async () => {
    const g = gate();
    const res = await app(g, 30, stalled).request(post("/up", silent()));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String(UPLOAD_RETRY_AFTER_SECONDS));
    expect(await res.json()).toMatchObject({ error: { code: "request.rate_limited" } });
    expect(g.held()).toBe(0);
  });

  it("NFR-12 a body that trickles past the total limit is refused at that limit, though no gap reaches the idle limit", async () => {
    const g = gate();
    const started = Date.now();
    const deadline = { idleMs: 50, totalMs: 60, largeTotalMs: 10_000 };
    const res = await app(g, 30, deadline).request(post("/up", trickle(5)));
    expect(res.status).toBe(429);
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(g.held()).toBe(0);
  });

  it("NFR-12 a reservation above the account share gets the shorter total limit", async () => {
    const g = gate();
    const started = Date.now();
    const deadline = { idleMs: 50, totalMs: 10_000, largeTotalMs: 60 };
    const res = await app(g, 60, deadline).request(post("/up", trickle(5)));
    expect(res.status).toBe(429);
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(g.held()).toBe(0);
  });

  it("NFR-12 a normal body passes the gate and its reservation is released when it ends", async () => {
    const g = gate();
    const deadline = { idleMs: 50, totalMs: 1_000, largeTotalMs: 1_000 };
    const res = await app(g, 30, deadline).request("/up", { method: "POST", body: "abc" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ size: 3 });
    expect(g.held()).toBe(0);
  });

  it("NFR-12 a handler that swallows the read error still gets 429 once the deadline has passed", async () => {
    const g = gate();
    const res = await app(g, 30, stalled).request(post("/swallow", silent()));
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: { code: "request.rate_limited" } });
    expect(g.held()).toBe(0);
  });

  it("NFR-12 a held body that stalls gives its bytes back while the handler still runs", async () => {
    const g = gate();
    const seen: number[] = [];
    const res = await app(g, 30, stalled, seen).request(post("/stall", silent()));
    expect(seen).toEqual([0]);
    expect(res.status).toBe(429);
  });

  it("NFR-12 after a large reservation of an account expires, its next large request waits out twice the time held and is refused 429 with the rest as Retry-After", async () => {
    const g = gate();
    const slow = { idleMs: 300, totalMs: 10_000, largeTotalMs: 10_000 };
    const first = await app(g, 60, slow).request(post("/up", silent()));
    expect(first.status).toBe(429);
    expect(g.held()).toBe(0);
    const second = await app(g, 60, slow).request(post("/up", silent()));
    expect(second.status).toBe(429);
    expect(second.headers.get("retry-after")).toBe("1");
    expect(g.held()).toBe(0);
  });
});
