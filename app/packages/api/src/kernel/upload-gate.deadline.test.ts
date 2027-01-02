import type { AccountData } from "@pflanzendex/core";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthEnv } from "./auth-env";
import type { DeadlineLimits } from "./body-deadline";
import { bodyWeight, uploadGate } from "./upload-gate";
import {
  createUploadGate,
  UPLOAD_RETRY_AFTER_SECONDS,
  UPLOAD_WAIT_MS,
  type UploadGate,
} from "./upload-queue";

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

const post = (
  path: string,
  body: ReadableStream<Uint8Array>,
  headers: Record<string, string> = {},
) =>
  new Request(`http://test${path}`, {
    method: "POST",
    body,
    duplex: "half",
    headers,
  } as RequestInit);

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

const MIB = 1024 * 1024;

/** The headers of an upload that declares 15 MiB. */
const DECLARED = { "content-length": String(15 * MIB) };

/** A body of one chunk with the text, then the end. */
const once = (text: string) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new TextEncoder().encode(text));
      c.close();
    },
  });

/** A route that holds the bytes its body declares, or 15 MiB when the length is unknown (bodyWeight, NFR-12). */
function shared(g: UploadGate) {
  const routes = new Hono<AuthEnv>();
  routes.use("*", async (c, next) => {
    c.set("account", { id: "a", data: {} as AccountData });
    await next();
  });
  routes.post(
    "/up",
    uploadGate((c) => bodyWeight(c, { factor: 1, largest: 15 * MIB }), { gate: g }),
    async (c) => {
      const bytes = await c.req.arrayBuffer();
      return c.json({ size: bytes.byteLength });
    },
  );
  return routes;
}

/**
 * Moves the fake clock from timer to timer until `done()` holds; returns the elapsed ms, or Infinity when `done()`
 * does not hold within `limitMs`.
 */
async function elapsedUntil(done: () => boolean, limitMs: number): Promise<number> {
  const start = Date.now();
  for (let steps = 0; steps < 10_000 && !done(); steps += 1) {
    if (Date.now() - start >= limitMs) break;
    await vi.advanceTimersToNextTimerAsync();
  }
  return done() ? Date.now() - start : Number.POSITIVE_INFINITY;
}

/**
 * Three trickling uploads of one account hold its share (45 MiB, the account share of the gate), and a fourth upload of
 * that account waits behind them. The queue outlasts a stall here (200 s), so the answer shows when the share is given
 * back: the fourth is admitted when the first receive window has passed.
 */
async function stallsHoldTheShare(headers: Record<string, string>) {
  const g = createUploadGate({ waitMs: 200_000 });
  const routes = shared(g);
  const stalls = [1, 2, 3].map(() => routes.request(post("/up", trickle(5_000), headers)));
  const fourth = routes.request(post("/up", once("abc")));
  await vi.advanceTimersByTimeAsync(0);
  expect(g.held()).toBe(45 * MIB);
  expect(g.waiting()).toBe(1);
  const admitted = await elapsedUntil(() => g.waiting() === 0, 200_000);
  const answers = await Promise.all([...stalls, fourth]);
  return { admitted, statuses: answers.map((r) => r.status), held: g.held() };
}

describe("NFR-12 a trickling upload gives its share back at the end of its first receive window", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("NFR-12 three trickling uploads that declare 15 MiB hold the account share, and a fourth is admitted at 30 s, not after 180 s", async () => {
    const r = await stallsHoldTheShare(DECLARED);
    expect(r.admitted).toBe(30_000);
    expect(r.statuses).toEqual([429, 429, 429, 200]);
    expect(r.held).toBe(0);
  });

  it("NFR-12 three trickling uploads without a declared length hold the account share, and a fourth is admitted at 30 s, not after 180 s", async () => {
    const r = await stallsHoldTheShare({});
    expect(r.admitted).toBe(30_000);
    expect(r.statuses).toEqual([429, 429, 429, 200]);
    expect(r.held).toBe(0);
  });

  it("NFR-12 a queued upload that gives up at the 20 s queue wait is admitted on its retry, once the first receive window has passed", async () => {
    const g = createUploadGate();
    const routes = shared(g);
    const stalls = [1, 2, 3].map(() => routes.request(post("/up", trickle(5_000), DECLARED)));
    await vi.advanceTimersByTimeAsync(0);
    const queued = Promise.resolve(routes.request(post("/up", once("abc"))));
    let answered = false;
    void queued.then(() => {
      answered = true;
    });
    expect(await elapsedUntil(() => answered, 60_000)).toBe(UPLOAD_WAIT_MS);
    const refused = await queued;
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe(String(UPLOAD_RETRY_AFTER_SECONDS));
    await vi.advanceTimersByTimeAsync(UPLOAD_RETRY_AFTER_SECONDS * 1_000);
    expect(g.held()).toBe(0);
    const retry = await routes.request(post("/up", once("abc")));
    expect(retry.status).toBe(200);
    expect((await Promise.all(stalls)).map((r) => r.status)).toEqual([429, 429, 429]);
  });
});
