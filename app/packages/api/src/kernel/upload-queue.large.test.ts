import { describe, expect, it } from "vitest";
import type { Admission } from "./upload-queue";
import { createUploadGate, UPLOAD_RETRY_AFTER_SECONDS } from "./upload-queue";

// Budget 100, one account's share 40: a request of 40 is normal, 60 or 70 is large (above the share).
type Granted = Extract<Admission, { admitted: true }>;

function granted(a: Admission): Granted {
  if (!a.admitted)
    throw new Error(`expected the request to be admitted, refused with ${a.retryAfter}`);
  return a;
}

/** A clock the test moves by hand, so that the cool-down is exact. */
function clocked(waitMs = 5_000) {
  let now = 0;
  const gate = createUploadGate({ budget: 100, accountShare: 40, waitMs, now: () => now });
  return { gate, at: (ms: number) => (now = ms) };
}

describe("NFR-12 one account holds one large reservation at a time", () => {
  it("NFR-12 the second large request of an account is refused at once while the first is held", async () => {
    const { gate } = clocked();
    const first = granted(await gate.admit("a", 60));
    expect(first.large).toBe(true);
    expect(await gate.admit("a", 60)).toEqual({
      admitted: false,
      retryAfter: UPLOAD_RETRY_AFTER_SECONDS,
    });
    expect(gate.held()).toBe(60);
    first.release();
  });

  it("NFR-12 a large request of an account that waits for the budget blocks that account's next large request", async () => {
    const { gate } = clocked();
    const holder = granted(await gate.admit("h", 40));
    const waiting = gate.admit("a", 70);
    expect(gate.waiting()).toBe(1);
    expect(await gate.admit("a", 70)).toEqual({
      admitted: false,
      retryAfter: UPLOAD_RETRY_AFTER_SECONDS,
    });
    holder.release();
    expect(granted(await waiting).large).toBe(true);
  });

  it("NFR-12 a second account's upload gets in while the first account's large reservation is held", async () => {
    const { gate } = clocked();
    const first = granted(await gate.admit("a", 60));
    const other = granted(await gate.admit("b", 40));
    expect(other.large).toBe(false);
    expect(gate.held()).toBe(100);
    other.release();
    first.release();
  });

  it("NFR-12 a normal request is never counted as large, so one account may take its share again and again", async () => {
    const { gate } = clocked();
    const first = granted(await gate.admit("a", 40));
    expect(first.large).toBe(false);
    first.release();
    const second = granted(await gate.admit("a", 40));
    expect(second.large).toBe(false);
    second.release();
  });
});

describe("NFR-12 after a large reservation ends, the account's next large one waits twice the time it was held", () => {
  it("NFR-12 the next large request is refused with Retry-After of the rest of the cool-down, in whole seconds", async () => {
    const { gate, at } = clocked();
    at(1_000);
    const first = granted(await gate.admit("a", 60));
    at(3_000);
    first.release();
    at(4_500);
    // Held 2 000 ms, so the cool-down runs until 3 000 + 4 000 = 7 000 ms: 2 500 ms are left, rounded up to 3 s.
    expect(await gate.admit("a", 60)).toEqual({ admitted: false, retryAfter: 3 });
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 the cool-down is the account's own: another account's large request gets in at once", async () => {
    const { gate, at } = clocked();
    at(0);
    const first = granted(await gate.admit("a", 60));
    at(1_000);
    first.release();
    at(1_500);
    expect(granted(await gate.admit("b", 60)).large).toBe(true);
  });

  it("NFR-12 the next large request is admitted once the cool-down has passed", async () => {
    const { gate, at } = clocked();
    at(1_000);
    const first = granted(await gate.admit("a", 60));
    at(3_000);
    first.release();
    at(7_000);
    expect(granted(await gate.admit("a", 60)).large).toBe(true);
  });

  it("NFR-12 a large request that leaves the queue without a reservation starts no cool-down", async () => {
    const { gate } = clocked(20);
    const holder = granted(await gate.admit("h", 40));
    expect(await gate.admit("a", 70)).toEqual({
      admitted: false,
      retryAfter: UPLOAD_RETRY_AFTER_SECONDS,
    });
    holder.release();
    expect(granted(await gate.admit("a", 70)).large).toBe(true);
  });
});
