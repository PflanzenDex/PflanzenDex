import type { AccountData } from "@pflanzendex/core";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { AuthEnv } from "./auth-env";
import {
  INTERNAL_CALL_ENV,
  UPLOAD_GATE,
  bodyWeight,
  isInternalCall,
  uploadGate,
  type WeightRule,
} from "./upload-gate";
import {
  ACCOUNT_SHARE_BYTES,
  UPLOAD_BUDGET_BYTES,
  UPLOAD_QUEUE_MAX,
  UPLOAD_QUEUE_PER_ACCOUNT,
  UPLOAD_RETRY_AFTER_SECONDS,
  UPLOAD_WAIT_MS,
  createUploadGate,
  type Admission,
  type UploadGate,
} from "./upload-queue";

// Small numbers keep the arithmetic readable: budget 100, one account at most 40, a wait of 40 ms.
const small = (extra: Parameters<typeof createUploadGate>[0] = {}) =>
  createUploadGate({ budget: 100, accountShare: 40, waitMs: 40, ...extra });

type Admitted = Extract<Admission, { admitted: true }>;
const isAdmitted = (a: Admission): a is Admitted => a.admitted;

/** Releases every admitted request of a list as it arrives, so the queue keeps moving. */
const drain = (waiting: Promise<Admission>[]) =>
  Promise.all(
    waiting.map((w) =>
      w.then((a) => {
        if (isAdmitted(a)) a.release();
        return a.admitted;
      }),
    ),
  );

describe("NFR-12 the upload gate admits by the byte budget of the process", () => {
  it("NFR-12 admits a request that fits at once and gives its bytes back on release", async () => {
    const gate = small();
    const a = await gate.admit("a", 30);
    expect(a.admitted).toBe(true);
    expect(gate.held()).toBe(30);
    if (isAdmitted(a)) a.release();
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 a request over the budget waits and is admitted when another request releases", async () => {
    const gate = small({ waitMs: 5_000 });
    const first = await gate.admit("a", 60);
    const second = gate.admit("b", 60);
    expect(gate.waiting()).toBe(1);
    if (isAdmitted(first)) first.release();
    expect((await second).admitted).toBe(true);
    expect(gate.held()).toBe(60);
  });

  it("NFR-12 a waiting request that gets no room within the wait time is refused with Retry-After", async () => {
    const gate = small();
    const holder = await gate.admit("a", 60);
    const started = Date.now();
    const refused = await gate.admit("b", 60);
    expect(refused).toEqual({ admitted: false, retryAfter: UPLOAD_RETRY_AFTER_SECONDS });
    expect(Date.now() - started).toBeGreaterThanOrEqual(30);
    expect(gate.waiting()).toBe(0);
    if (isAdmitted(holder)) holder.release();
  });

  it("NFR-12 at most 32 requests wait in total: the 33rd is refused at once", async () => {
    const gate = createUploadGate({ budget: 10, accountShare: 10, waitMs: 5_000 });
    const holder = await gate.admit("holder", 10);
    const waiting = Array.from({ length: UPLOAD_QUEUE_MAX }, (_, i) => gate.admit(`u${i}`, 5));
    expect(gate.waiting()).toBe(UPLOAD_QUEUE_MAX);
    const started = Date.now();
    expect((await gate.admit("late", 5)).admitted).toBe(false);
    expect(Date.now() - started).toBeLessThan(1_000);
    if (isAdmitted(holder)) holder.release();
    expect(await drain(waiting)).toEqual(Array(UPLOAD_QUEUE_MAX).fill(true));
  });

  it("NFR-12 at most 4 requests of one account wait: the fifth is refused while another account can still wait", async () => {
    const gate = small({ waitMs: 5_000 });
    const holder = await gate.admit("holder", 100);
    const mine = Array.from({ length: UPLOAD_QUEUE_PER_ACCOUNT }, () => gate.admit("a", 10));
    expect((await gate.admit("a", 10)).admitted).toBe(false);
    const other = gate.admit("b", 10);
    expect(gate.waiting()).toBe(UPLOAD_QUEUE_PER_ACCOUNT + 1);
    if (isAdmitted(holder)) holder.release();
    expect((await other).admitted).toBe(true);
    expect(await drain(mine)).toEqual(Array(UPLOAD_QUEUE_PER_ACCOUNT).fill(true));
  });

  it("NFR-12 one account holds at most its share, so its second request waits although the budget has room", async () => {
    const gate = small({ waitMs: 5_000 });
    const first = await gate.admit("a", 30);
    const second = gate.admit("a", 30);
    expect(gate.waiting()).toBe(1);
    expect(gate.heldBy("a")).toBe(30);
    if (isAdmitted(first)) first.release();
    expect((await second).admitted).toBe(true);
  });

  it("NFR-12 a demo-like account that fills its share cannot block a second account", async () => {
    const gate = small({ waitMs: 5_000 });
    const first = await gate.admit("demo", 40);
    const queued = [gate.admit("demo", 40), gate.admit("demo", 40)];
    expect(gate.heldBy("demo")).toBe(40);
    const visitor = await gate.admit("visitor", 40);
    expect(visitor.admitted).toBe(true);
    expect(gate.held()).toBe(80);
    if (isAdmitted(visitor)) visitor.release();
    if (isAdmitted(first)) first.release();
    expect(await drain(queued)).toEqual([true, true]);
  });

  it("NFR-12 a request above the budget is admitted only when nothing else is held", async () => {
    const gate = small({ waitMs: 5_000 });
    const small1 = await gate.admit("a", 10);
    const huge = gate.admit("b", 150);
    expect(gate.waiting()).toBe(1);
    if (isAdmitted(small1)) small1.release();
    expect((await huge).admitted).toBe(true);
    expect(gate.held()).toBe(150);
  });

  it("NFR-12 a request above only the account share is admitted only when its account holds nothing", async () => {
    const gate = small({ waitMs: 5_000 });
    const mine = await gate.admit("a", 10);
    const bigOwn = gate.admit("a", 60);
    const other = await gate.admit("b", 10);
    expect(other.admitted).toBe(true);
    expect(gate.waiting()).toBe(1);
    if (isAdmitted(mine)) mine.release();
    if (isAdmitted(other)) other.release();
    expect((await bigOwn).admitted).toBe(true);
  });

  it("NFR-12 a waiter the budget holds back blocks every later request, even one that fits; its account's later request waits too", async () => {
    const gate = small({ waitMs: 5_000 });
    const holder = await gate.admit("holder", 60);
    const blockedFirst = gate.admit("a", 60);
    const otherLater = gate.admit("b", 5);
    const sameAccountLater = gate.admit("a", 5);
    expect(gate.waiting()).toBe(3);
    expect(gate.held()).toBe(60);
    if (isAdmitted(holder)) holder.release();
    expect(gate.waiting()).toBe(1);
    expect(gate.held()).toBe(65);
    const first = await blockedFirst;
    expect(first.admitted).toBe(true);
    expect((await otherLater).admitted).toBe(true);
    if (isAdmitted(first)) first.release();
    expect((await sameAccountLater).admitted).toBe(true);
  });
});

describe("NFR-12 the upload gate gives the bytes back on every end of a request", () => {
  it("NFR-12 an aborted waiter leaves the queue and holds nothing, and the next waiter is admitted", async () => {
    const gate = small({ waitMs: 5_000 });
    const holder = await gate.admit("holder", 100);
    const controller = new AbortController();
    const aborted = gate.admit("a", 60, controller.signal);
    const next = gate.admit("b", 60);
    controller.abort();
    expect((await aborted).admitted).toBe(false);
    expect(gate.waiting()).toBe(1);
    if (isAdmitted(holder)) holder.release();
    expect((await next).admitted).toBe(true);
    expect(gate.held()).toBe(60);
  });

  it("NFR-12 a request whose signal is already aborted is refused at once and holds nothing", async () => {
    const gate = small();
    expect((await gate.admit("a", 10, AbortSignal.abort())).admitted).toBe(false);
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 the release is idempotent: a second call gives nothing back twice", async () => {
    const gate = small();
    const a = await gate.admit("a", 30);
    if (!isAdmitted(a)) throw new Error("not admitted");
    a.release();
    a.release();
    expect(gate.held()).toBe(0);
  });
});

/** A small app with the gate: the account comes from a test header, the body is read in the handler. */
function app(gate: UploadGate, weight: number) {
  const routes = new Hono<AuthEnv>();
  routes.use("*", async (c, next) => {
    c.set("account", { id: c.req.header("x-account") ?? "a", data: {} as AccountData });
    await next();
  });
  routes.post(
    "/up",
    uploadGate(() => weight, { gate }),
    async (c) => {
      const bytes = await c.req.arrayBuffer();
      return c.json({ size: bytes.byteLength });
    },
  );
  routes.post(
    "/boom",
    uploadGate(() => weight, { gate }),
    () => {
      throw new Error("boom");
    },
  );
  return routes;
}

describe("NFR-12 the middleware of the upload gate", () => {
  it("NFR-12 the bytes are released when the handler throws", async () => {
    const gate = small();
    const res = await app(gate, 30).request("/boom", { method: "POST" });
    expect(res.status).toBe(500);
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 a refused request answers 429 with Retry-After and the code request.rate_limited", async () => {
    const gate = small({ waitMs: 10 });
    const holder = await gate.admit("holder", 100);
    const res = await app(gate, 60).request("/up", {
      method: "POST",
      body: "x",
      headers: { "x-account": "b" },
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String(UPLOAD_RETRY_AFTER_SECONDS));
    expect(await res.json()).toMatchObject({ error: { code: "request.rate_limited" } });
    if (isAdmitted(holder)) holder.release();
  });

  it("NFR-12 the body of a waiting request is not read until it is admitted", async () => {
    const gate = small({ waitMs: 5_000 });
    const holder = await gate.admit("holder", 100);
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulled += 1;
          controller.enqueue(new Uint8Array([1, 2, 3]));
          if (pulled === 2) controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    const request = new Request("http://test/up", {
      method: "POST",
      body,
      duplex: "half",
    } as RequestInit);
    const pending = app(gate, 60).request(request);
    await new Promise((done) => setTimeout(done, 20));
    expect(gate.waiting()).toBe(1);
    expect(pulled).toBe(0);
    if (isAdmitted(holder)) holder.release();
    const res = await pending;
    expect(await res.json()).toEqual({ size: 6 });
    expect(pulled).toBeGreaterThan(0);
    expect(gate.held()).toBe(0);
  });
});

describe("NFR-12 the weight of a request is its factor times its body", () => {
  /** The weight the gate would reserve for a request with these headers (no body is sent). */
  const weigh = async (
    headers: Record<string, string>,
    rule: WeightRule = { factor: 3, largest: 1000, floor: 0 },
  ) => {
    const routes = new Hono();
    let weight: number | undefined = -1;
    routes.post("/w", (c) => {
      weight = bodyWeight(c, rule);
      return c.text("ok");
    });
    await routes.request("/w", { method: "POST", headers });
    return weight;
  };

  it("NFR-12 a declared length is weighed by the factor; no declared length weighs the largest body", async () => {
    expect(await weigh({ "content-length": "100" })).toBe(300);
    expect(await weigh({ "content-length": "100", "transfer-encoding": "chunked" })).toBe(3000);
    expect(await weigh({ "content-length": "12ab" })).toBe(3000);
  });

  it("NFR-12 a declared length above the largest body or at most the floor reserves nothing", async () => {
    expect(await weigh({ "content-length": "1001" })).toBeUndefined();
    expect(
      await weigh({ "content-length": "50" }, { factor: 8, largest: 1000, floor: 50 }),
    ).toBeUndefined();
    expect(await weigh({ "content-length": "51" }, { factor: 8, largest: 1000, floor: 50 })).toBe(
      408,
    );
  });

  it("NFR-12 a minimum weight holds at least the whole upload limit of a photo, and a larger declared length weighs above it", async () => {
    const photo = { factor: 3, largest: 1000, minimum: 400 };
    expect(await weigh({ "content-length": "10" }, photo)).toBe(400);
    expect(await weigh({ "content-length": "200" }, photo)).toBe(600);
    expect(await weigh({ "transfer-encoding": "chunked" }, photo)).toBe(3000);
  });

  it("NFR-12 the module gate has the starting values: 96 MiB budget (the read lane takes 24 of the 120), 45 MiB per account, 20 s, 32 and 4 waiting", () => {
    const MIB = 1024 * 1024;
    expect(UPLOAD_BUDGET_BYTES).toBe(96 * MIB);
    expect(ACCOUNT_SHARE_BYTES).toBe(45 * MIB);
    expect(UPLOAD_WAIT_MS).toBe(20_000);
    expect([UPLOAD_QUEUE_MAX, UPLOAD_QUEUE_PER_ACCOUNT]).toEqual([32, 4]);
    expect(UPLOAD_GATE.held()).toBe(0);
  });
});

describe("NFR-12 an in-process call is marked by the environment, never by a header", () => {
  it("NFR-12 only a call with the internal environment is internal; a header named like the marker changes nothing", async () => {
    const routes = new Hono();
    const seen: boolean[] = [];
    routes.post("/x", (c) => {
      seen.push(isInternalCall(c));
      return c.text("ok");
    });
    await routes.request("/x", { method: "POST", headers: { "x-internal-call": "1" } });
    await routes.request("/x", { method: "POST" }, INTERNAL_CALL_ENV);
    expect(seen).toEqual([false, true]);
  });

  /** An app whose gate fits one 80-byte reservation only, with the outer route and the photo route both gated. */
  function photoApp() {
    const gate = small({ budget: 100, accountShare: 100, waitMs: 10 });
    const routes = new Hono<AuthEnv>();
    routes.use("*", async (c, next) => {
      c.set("account", { id: "a", data: {} as AccountData });
      await next();
    });
    routes.post(
      "/photo",
      uploadGate(() => 80, { gate }),
      (c) => c.text("stored"),
    );
    return { gate, routes };
  }

  it("NFR-12 an in-process photo call passes a gate that fits one reservation, because the outer request holds it", async () => {
    const { gate, routes } = photoApp();
    routes.post(
      "/outer",
      uploadGate(() => 80, { gate }),
      async (c) => {
        const inner = await routes.request("/photo", { method: "POST" }, INTERNAL_CALL_ENV);
        return c.text(String(inner.status));
      },
    );
    const res = await routes.request("/outer", { method: "POST" });
    expect(await res.text()).toBe("200");
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 a call that only carries an internal header is gated, and refused while the budget is full", async () => {
    const { gate, routes } = photoApp();
    routes.post(
      "/outer",
      uploadGate(() => 80, { gate }),
      async (c) => {
        const inner = await routes.request("/photo", {
          method: "POST",
          headers: { "x-internal-call": "1" },
        });
        return c.text(String(inner.status));
      },
    );
    const res = await routes.request("/outer", { method: "POST" });
    expect(await res.text()).toBe("429");
    expect(gate.held()).toBe(0);
  });
});
