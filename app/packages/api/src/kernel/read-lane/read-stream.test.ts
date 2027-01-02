import { describe, expect, it } from "vitest";
import { releaseWhenSent } from "./read-stream";

// NFR-12 (issue 3459): the end of a lease follows the bytes of an answer. The limits are injected small.
const fast = { idleMs: 20, totalMs: 1_000 };

const chunks = (...parts: number[][]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(new Uint8Array(part));
      controller.close();
    },
  });

const endless = () =>
  new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        controller.enqueue(new Uint8Array(4));
      },
    },
    { highWaterMark: 0 },
  );

describe("NFR-12 the lease ends with the answer", () => {
  it("NFR-12 the chunks pass unchanged and the end runs once, at the last chunk", async () => {
    let ends = 0;
    const reader = releaseWhenSent(chunks([1], [2, 3]), () => ends++).getReader();
    expect(Array.from((await reader.read()).value ?? [])).toEqual([1]);
    expect(ends).toBe(0);
    expect(Array.from((await reader.read()).value ?? [])).toEqual([2, 3]);
    expect(ends).toBe(0);
    expect((await reader.read()).done).toBe(true);
    expect(ends).toBe(1);
  });

  it("NFR-12 a client that cancels ends the lease at once and the body is not read further", async () => {
    let ends = 0;
    const reader = releaseWhenSent(endless(), () => ends++).getReader();
    await reader.read();
    expect(ends).toBe(0);
    await reader.cancel();
    expect(ends).toBe(1);
  });

  it("NFR-12 a client that takes nothing for the idle limit fails the answer and ends the lease", async () => {
    let ends = 0;
    const reader = releaseWhenSent(endless(), () => ends++, fast).getReader();
    await reader.read();
    await new Promise((resolve) => setTimeout(resolve, fast.idleMs * 3));
    await expect(reader.read()).rejects.toThrow("photo read idle");
    expect(ends).toBe(1);
  });

  it("NFR-12 an answer that runs past the total limit fails even while the client keeps taking chunks", async () => {
    let ends = 0;
    const reader = releaseWhenSent(endless(), () => ends++, {
      idleMs: 1_000,
      totalMs: 30,
    }).getReader();
    const taking = (async () => {
      for (;;) {
        await reader.read();
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
    })();
    await expect(taking).rejects.toThrow("photo read total");
    expect(ends).toBe(1);
  });
});
