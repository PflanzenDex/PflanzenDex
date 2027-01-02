/**
 * Receive deadlines of a request body that the upload gate holds (NFR-12, issues 3437 and 3482): a body that stalls or
 * trickles gives its bytes back. The timers run only while the body is incomplete.
 */

/** Longest wait for the next byte of a held body, in ms. */
export const BODY_IDLE_MS = 10_000;
/** Longest time from admission to the last byte of a reservation up to the account share, in ms. */
export const BODY_TOTAL_MS = 180_000;
/** The same for a reservation above the account share, in ms. */
export const BODY_LARGE_TOTAL_MS = 30_000;
/** Longest time for the head of a body of unknown length, read before anything is reserved, in ms. */
export const BODY_HEAD_TOTAL_MS = 30_000;
/**
 * Length of a receive window of a held body, in ms (NFR-12, issue 3482). The windows follow one another from the
 * admission of the body.
 */
export const BODY_WINDOW_MS = 30_000;
/**
 * Bytes that every receive window of a held body must deliver: 60 KiB, that is 2 KiB/s (16 kbit/s). A window that ends
 * with less expires the body as the idle and total limits do (issue 3482). At this floor a steady body gets 360 KiB
 * within BODY_TOTAL_MS; a 3 MiB photo needs about 17 KiB/s to arrive in time today, so a photo that arrives at a steady
 * speed above the floor is never cut by it. The rule reads no declared length: a body that declares 15 MiB and trickles
 * gives its share back after one window, as a body of unknown or false length does. Bytes do not carry over between
 * windows, so a fast head followed by a trickle is cut at the next window.
 */
export const BODY_WINDOW_MIN_BYTES = 60 * 1024;

/** The receive window of a held body: every window of `ms` must deliver `minBytes` (NFR-12, issue 3482). */
export interface ReceiveWindow {
  ms: number;
  minBytes: number;
}

export interface BodyDeadline {
  idleMs: number;
  totalMs: number;
  /** The receive window; absent for a body that reserves nothing (the head read of peekBody). */
  window?: ReceiveWindow;
}

export interface DeadlineLimits extends BodyDeadline {
  largeTotalMs: number;
  headTotalMs: number;
  window: ReceiveWindow;
}

export const BODY_DEADLINE: DeadlineLimits = {
  idleMs: BODY_IDLE_MS,
  totalMs: BODY_TOTAL_MS,
  largeTotalMs: BODY_LARGE_TOTAL_MS,
  headTotalMs: BODY_HEAD_TOTAL_MS,
  window: { ms: BODY_WINDOW_MS, minBytes: BODY_WINDOW_MIN_BYTES },
};

export interface GuardedBody {
  /** The body to read instead of the source; it errors once the deadline has passed. */
  stream: ReadableStream<Uint8Array>;
  /** True once the deadline has passed. */
  expired: () => boolean;
  /** Stops the timers; the stream keeps working without a deadline. */
  stop: () => void;
}

/** The receive windows of one body: `count` adds the bytes read, `stop` ends the windows. */
interface WindowWatch {
  count: (bytes: number) => void;
  stop: () => void;
}

/**
 * Starts the receive windows of a held body (NFR-12, issue 3482): a window that ends with fewer than `minBytes` counted
 * calls `expire`; the count starts again at zero for the next window.
 */
function watchWindows(rule: ReceiveWindow, expire: () => void): WindowWatch {
  let counted = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const close = (): void => {
    if (counted < rule.minBytes) {
      expire();
      return;
    }
    counted = 0;
    timer = setTimeout(close, rule.ms);
  };
  timer = setTimeout(close, rule.ms);
  return {
    count: (bytes) => {
      counted += bytes;
    },
    stop: () => clearTimeout(timer),
  };
}

/**
 * Wraps a request body so that reading it stops at the deadline: the source is cancelled, `onExpire` runs once (it
 * gives the reservation back) and the stream errors. The idle timer runs while a read waits for bytes; the total
 * timer runs until the body is complete or stopped. A guard with a receive window also counts the bytes read in each
 * window, from the start until the body is complete or stopped (NFR-12, issue 3482). The window runs whether or not a
 * read is pending, so a gated handler must read its body at once; the four gated routes of the repo do.
 */
export function guardBody(
  source: ReadableStream<Uint8Array>,
  deadline: BodyDeadline,
  onExpire: () => void,
): GuardedBody {
  const reader = source.getReader();
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  let expired = false;
  let stopped = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let windows: WindowWatch | undefined;

  const stop = (): void => {
    stopped = true;
    clearTimeout(idle);
    clearTimeout(total);
    windows?.stop();
  };
  const expire = (): void => {
    if (stopped) return;
    expired = true;
    stop();
    onExpire();
    void reader.cancel().catch(() => undefined);
    controller?.error(new Error("request body deadline"));
  };
  const total = setTimeout(expire, deadline.totalMs);
  if (deadline.window !== undefined) windows = watchWindows(deadline.window, expire);

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    async pull(c) {
      if (!stopped) idle = setTimeout(expire, deadline.idleMs);
      let part: Awaited<ReturnType<typeof reader.read>>;
      try {
        part = await reader.read();
      } catch (error) {
        stop();
        c.error(error);
        return;
      }
      clearTimeout(idle);
      if (expired) return;
      if (part.done) {
        stop();
        c.close();
        return;
      }
      windows?.count(part.value.byteLength);
      c.enqueue(part.value);
    },
    cancel(reason) {
      stop();
      return reader.cancel(reason);
    },
  });

  return { stream, expired: () => expired, stop };
}
