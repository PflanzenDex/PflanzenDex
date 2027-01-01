import { describe, expect, it } from "vitest";
import { guardBody } from "./body-deadline";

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
