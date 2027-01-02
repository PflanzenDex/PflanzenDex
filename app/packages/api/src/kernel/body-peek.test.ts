import { describe, expect, it } from "vitest";
import { PEEK_SLOTS, PEEK_SLOTS_PER_ACCOUNT, peekBody, replayed } from "./body-peek";

/** A source that never sends a byte. */
const silent = () =>
  new ReadableStream<Uint8Array>({ pull: () => new Promise<void>(() => undefined) });

/** A source of `n` chunks of 3 bytes (1, 2, 3 each), then the end. */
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

/** Reads a stream to its end and returns every byte in order. */
async function readAll(stream: ReadableStream<Uint8Array>): Promise<number[]> {
  const reader = stream.getReader();
  const out: number[] = [];
  for (;;) {
    const part = await reader.read();
    if (part.done) return out;
    out.push(...part.value);
  }
}

const deadline = { idleMs: 50, totalMs: 10_000 };
const stalled = { idleMs: 50, totalMs: 10_000 };

describe("NFR-12 a body of unknown length is read up to 1 MiB before anything is reserved", () => {
  it("NFR-12 a body that ends within the limit is returned whole, in one piece", async () => {
    const peek = await peekBody(chunks(2), 10, deadline, "a");
    expect(peek.state).toBe("ended");
    if (peek.state === "ended") expect([...peek.bytes]).toEqual([1, 2, 3, 1, 2, 3]);
  });

  it("NFR-12 an empty body ends within the limit with no bytes", async () => {
    const peek = await peekBody(chunks(0), 10, deadline, "a");
    expect(peek).toEqual({ state: "ended", bytes: new Uint8Array(0) });
  });

  it("NFR-12 a body above the limit keeps the head and the rest, and the replay gives every byte", async () => {
    const peek = await peekBody(chunks(5), 10, deadline, "a");
    expect(peek.state).toBe("longer");
    if (peek.state !== "longer") return;
    expect(peek.chunks).toHaveLength(4);
    expect(await readAll(replayed(peek.chunks, peek.rest))).toHaveLength(15);
  });

  it("NFR-12 a head that stalls expires at the idle limit and reserves nothing", async () => {
    const peek = await peekBody(silent(), 10, { idleMs: 20, totalMs: 10_000 }, "a");
    expect(peek).toEqual({ state: "expired" });
  });

  it("NFR-12 a head that fails for another reason is an error, not a refusal", async () => {
    const broken = new ReadableStream<Uint8Array>({
      pull: (c) => c.error(new Error("broken")),
    });
    await expect(peekBody(broken, 10, deadline, "a")).rejects.toThrow("broken");
  });

  it("NFR-12 at most PEEK_SLOTS heads are read at once: the next peek answers busy until one ends", async () => {
    const open = Array.from({ length: PEEK_SLOTS }, (_, i) =>
      peekBody(silent(), 10, stalled, `acc-${i}`),
    );
    expect(await peekBody(chunks(1), 10, stalled, "extra")).toEqual({ state: "busy" });
    const states = await Promise.all(open);
    expect(states.map((s) => s.state)).toEqual(Array(PEEK_SLOTS).fill("expired"));
    expect((await peekBody(chunks(1), 10, stalled, "extra")).state).toBe("ended");
  });

  it("NFR-12 at most PEEK_SLOTS_PER_ACCOUNT heads of one account are read at once, and another account's head still gets in", async () => {
    const open = Array.from({ length: PEEK_SLOTS_PER_ACCOUNT }, () =>
      peekBody(silent(), 10, stalled, "a"),
    );
    expect(await peekBody(chunks(1), 10, stalled, "a")).toEqual({ state: "busy" });
    expect((await peekBody(chunks(1), 10, stalled, "b")).state).toBe("ended");
    const states = await Promise.all(open);
    expect(states.map((s) => s.state)).toEqual(Array(PEEK_SLOTS_PER_ACCOUNT).fill("expired"));
    expect((await peekBody(chunks(1), 10, stalled, "a")).state).toBe("ended");
  });
});

describe("NFR-12 the replayed body gives the head first, then the rest of the source", () => {
  it("NFR-12 the replay yields the head chunks, then the rest, in order", async () => {
    const rest = chunks(1).getReader();
    const body = replayed([new Uint8Array([9]), new Uint8Array([8])], rest);
    expect(await readAll(body)).toEqual([9, 8, 1, 2, 3]);
  });

  it("NFR-12 cancelling the replay cancels the rest of the source", async () => {
    let cancelled = false;
    const source = new ReadableStream<Uint8Array>({
      pull: (c) => c.enqueue(new Uint8Array([1])),
      cancel() {
        cancelled = true;
      },
    });
    const body = replayed([new Uint8Array([0])], source.getReader());
    await body.cancel();
    expect(cancelled).toBe(true);
  });
});
