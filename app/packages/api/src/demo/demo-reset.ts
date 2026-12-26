import { appError } from "@pflanzendex/core";

// The reset of the demo accounts before a session (US-ACC-07): one reset at a time and at most one attempt per window, so a
// visitor who taps often cannot hammer the database. A failed or timed-out attempt is not repeated inside the window either:
// the taps of that window are answered `demo.reset_unavailable`, so a failing reset cannot run on every queued tap.

/** Starting value, assumption (US-ACC-07): at most one reset attempt per 30 seconds. */
export const DEMO_RESET_WINDOW_MS = 30_000;

/** Starting value, assumption (US-ACC-07): a reset that runs longer is given up and counts as failed. */
export const DEMO_RESET_TIMEOUT_MS = 20_000;

export type DemoReadiness =
  { ok: true; state: "reset" | "kept" } | { ok: false; error: ReturnType<typeof appError> };

export type DemoReset = {
  /**
   * Resolves when the demo data is ready for a session: `reset` when it was reset now, `kept` inside the window. A failed,
   * timed-out or refused reset answers `ok: false` with `demo.reset_unavailable` (503).
   */
  ready(): Promise<DemoReadiness>;
};

export function demoReset(opt: {
  /** Deletes the demo data and seeds it again. */
  reset: () => Promise<void>;
  now?: () => number;
  windowMs?: number;
  timeoutMs?: number;
}): DemoReset {
  const now = opt.now ?? Date.now;
  const windowMs = opt.windowMs ?? DEMO_RESET_WINDOW_MS;
  const timeoutMs = opt.timeoutMs ?? DEMO_RESET_TIMEOUT_MS;
  // The start of the last attempt, successful or not: the window counts attempts, not only successes.
  let lastAttempt = Number.NEGATIVE_INFINITY;
  let lastFailed = false;
  // Every attempt waits for the one before it, and that one settles only when its reset has really ended. A reset that outlives
  // its timeout therefore never overlaps the next one; only the callers are answered at the timeout.
  let tail: Promise<DemoReadiness> = Promise.resolve({ ok: true, state: "kept" });
  const unavailable = (): DemoReadiness => ({
    ok: false,
    error: appError("demo.reset_unavailable"),
  });
  const attempt = async (): Promise<DemoReadiness> => {
    if (now() - lastAttempt < windowMs)
      return lastFailed ? unavailable() : { ok: true, state: "kept" };
    lastAttempt = now();
    try {
      await opt.reset();
      lastFailed = false;
      return { ok: true, state: "reset" };
    } catch (cause) {
      lastFailed = true;
      // Logged without any user data: the message of the failure only (P-10).
      console.error("demo reset failed", cause instanceof Error ? cause.message : "unknown");
      return unavailable();
    }
  };
  return {
    ready() {
      const turn = tail.then(attempt);
      tail = turn;
      return within(turn, timeoutMs, () => {
        console.error("demo reset timed out");
        return unavailable();
      });
    },
  };
}

/** The answer or, after `ms`, the fallback. The work itself is not cancelled: its end is seen by the next attempt. */
function within<T>(work: Promise<T>, ms: number, fallback: () => T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<T>((done) => {
    timer = setTimeout(() => done(fallback()), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}
