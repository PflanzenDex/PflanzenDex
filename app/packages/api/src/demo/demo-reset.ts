// The reset of the demo accounts before a session (US-ACC-07): one reset at a time, and no second reset within the window,
// so a visitor who taps often cannot hammer the database. A tap inside the window starts on the current state.

/** Starting value, assumption (US-ACC-07): at most one reset per 30 seconds. */
export const DEMO_RESET_WINDOW_MS = 30_000;

export type DemoReset = {
  /** Resolves when the demo data is ready for a session: `reset` when it was reset now, `kept` inside the window. */
  ready(): Promise<"reset" | "kept">;
};

export function demoReset(opt: {
  /** Deletes the demo data and seeds it again. A failure rejects the caller; the next entry tries again. */
  reset: () => Promise<void>;
  now?: () => number;
  windowMs?: number;
}): DemoReset {
  const now = opt.now ?? Date.now;
  const windowMs = opt.windowMs ?? DEMO_RESET_WINDOW_MS;
  let lastReset = Number.NEGATIVE_INFINITY;
  // Every call waits for the one before it, so two resets never overlap and a tap queued behind a reset sees its result.
  let queue: Promise<unknown> = Promise.resolve();
  return {
    ready() {
      const run = queue.then(async () => {
        if (now() - lastReset < windowMs) return "kept" as const;
        await opt.reset();
        lastReset = now();
        return "reset" as const;
      });
      queue = run.catch(() => undefined);
      return run;
    },
  };
}
