import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BODY_DEADLINE, guardBody } from "./body-deadline";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** A source that never sends a byte. */
const silent = () =>
  new ReadableStream<Uint8Array>({ pull: () => new Promise<void>(() => undefined) });

/** A source that sends one byte every `gap` ms and never ends. */
const trickle = (gap: number) => {
  let cancelled = false;
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      await sleep(gap);
      if (!cancelled) c.enqueue(new Uint8Array([1]));
    },
    cancel() {
      cancelled = true;
    },
  });
};

/** A source of `n` chunks of 3 bytes, then the end. */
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

/** Reads a stream to its end and returns the number of bytes. */
async function readAll(stream: ReadableStream<Uint8Array>): Promise<number> {
  const reader = stream.getReader();
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) return size;
    size += part.value.byteLength;
  }
}

describe("NFR-12 a held request body has a receive deadline", () => {
  it("NFR-12 a body that never sends a byte fails at the idle limit and gives its bytes back once", async () => {
    let released = 0;
    const guard = guardBody(silent(), { idleMs: 20, totalMs: 10_000 }, () => {
      released += 1;
    });
    await expect(readAll(guard.stream)).rejects.toThrow();
    expect(guard.expired()).toBe(true);
    expect(released).toBe(1);
  });

  it("NFR-12 a body that trickles fails at the total limit, though no gap reaches the idle limit", async () => {
    let released = 0;
    const started = Date.now();
    const guard = guardBody(trickle(5), { idleMs: 50, totalMs: 60 }, () => {
      released += 1;
    });
    await expect(readAll(guard.stream)).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(guard.expired()).toBe(true);
    expect(released).toBe(1);
  });

  it("NFR-12 a complete body passes unchanged, and its timers stop at the last byte", async () => {
    let released = 0;
    const guard = guardBody(chunks(3), { idleMs: 50, totalMs: 30 }, () => {
      released += 1;
    });
    expect(await readAll(guard.stream)).toBe(9);
    await sleep(60);
    expect(guard.expired()).toBe(false);
    expect(released).toBe(0);
  });

  it("NFR-12 a stopped guard never expires, so a body that is no longer read is not cut", async () => {
    let released = 0;
    const guard = guardBody(silent(), { idleMs: 10, totalMs: 20 }, () => {
      released += 1;
    });
    guard.stop();
    await sleep(50);
    expect(guard.expired()).toBe(false);
    expect(released).toBe(0);
  });

  it("NFR-12 cancelling the guarded stream cancels the source", async () => {
    let cancelled = false;
    const source = new ReadableStream<Uint8Array>({
      pull: () => new Promise<void>(() => undefined),
      cancel() {
        cancelled = true;
      },
    });
    const guard = guardBody(source, { idleMs: 10_000, totalMs: 10_000 }, () => undefined);
    await guard.stream.cancel();
    expect(cancelled).toBe(true);
    guard.stop();
  });
});

/** A source that sends `head` bytes at once, then one byte every `gap` ms and never ends. */
const headThenTrickle = (head: number, gap: number) => {
  let sentHead = false;
  let open = true;
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      if (!sentHead) {
        sentHead = true;
        c.enqueue(new Uint8Array(head));
        return;
      }
      await sleep(gap);
      if (open) c.enqueue(new Uint8Array([1]));
    },
    cancel() {
      open = false;
    },
  });
};

/** A source that sends `count` chunks of `chunk` bytes, one every `gap` ms, then ends. */
const steady = (chunk: number, gap: number, count: number) => {
  let left = count;
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      if (left === 0) {
        c.close();
        return;
      }
      await sleep(gap);
      left -= 1;
      c.enqueue(new Uint8Array(chunk));
    },
  });
};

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

/** The receive window of a held body: 30 s, at least 60 KiB in each window (NFR-12, issue 3482). */
const WINDOWED = {
  idleMs: 10_000,
  totalMs: 180_000,
  window: { ms: 30_000, minBytes: 60 * 1024 },
};

describe("NFR-12 the receive window of a held body: 30 s, at least 60 KiB in each window", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("NFR-12 the default receive window is 30 s and must deliver 60 KiB, 2 KiB/s", () => {
    expect(BODY_DEADLINE.window).toEqual({ ms: 30_000, minBytes: 60 * 1024 });
  });

  it("NFR-12 a body that trickles, faster than the idle limit, is cut at the end of its first receive window", async () => {
    let released = 0;
    const guard = guardBody(trickle(5_000), WINDOWED, () => {
      released += 1;
    });
    void readAll(guard.stream).catch(() => undefined);
    expect(await elapsedUntil(() => guard.expired(), 180_000)).toBe(30_000);
    expect(released).toBe(1);
  });

  it("NFR-12 a fast head does not carry over: a trickle after it is cut at the next receive window", async () => {
    const guard = guardBody(headThenTrickle(1024 * 1024, 5_000), WINDOWED, () => undefined);
    void readAll(guard.stream).catch(() => undefined);
    expect(await elapsedUntil(() => guard.expired(), 180_000)).toBe(60_000);
  });

  it("NFR-12 a steady body above the floor completes, and its timers stop at the last byte", async () => {
    let released = 0;
    const guard = guardBody(steady(5 * 1024, 2_000, 50), WINDOWED, () => {
      released += 1;
    });
    const size = readAll(guard.stream);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(await size).toBe(50 * 5 * 1024);
    await vi.advanceTimersByTimeAsync(200_000);
    expect(guard.expired()).toBe(false);
    expect(released).toBe(0);
  });
});
