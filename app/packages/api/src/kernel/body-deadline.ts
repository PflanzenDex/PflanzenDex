/**
 * Receive deadlines of a request body that the upload gate holds (NFR-12, issue 3437): a body that stalls or trickles
 * gives its bytes back. The timers run only while the body is incomplete.
 */

/** Longest wait for the next byte of a held body, in ms. */
export const BODY_IDLE_MS = 10_000;
/** Longest time from admission to the last byte of a reservation up to the account share, in ms. */
export const BODY_TOTAL_MS = 180_000;
/** The same for a reservation above the account share, in ms. */
export const BODY_LARGE_TOTAL_MS = 30_000;
/** Longest time for the head of a body of unknown length, read before anything is reserved, in ms. */
export const BODY_HEAD_TOTAL_MS = 30_000;

export interface BodyDeadline {
  idleMs: number;
  totalMs: number;
}

export interface DeadlineLimits extends BodyDeadline {
  largeTotalMs: number;
  headTotalMs: number;
}

export const BODY_DEADLINE: DeadlineLimits = {
  idleMs: BODY_IDLE_MS,
  totalMs: BODY_TOTAL_MS,
  largeTotalMs: BODY_LARGE_TOTAL_MS,
  headTotalMs: BODY_HEAD_TOTAL_MS,
};

export interface GuardedBody {
  /** The body to read instead of the source; it errors once the deadline has passed. */
  stream: ReadableStream<Uint8Array>;
  /** True once the deadline has passed. */
  expired: () => boolean;
  /** Stops the timers; the stream keeps working without a deadline. */
  stop: () => void;
}

/**
 * Wraps a request body so that reading it stops at the deadline: the source is cancelled, `onExpire` runs once (it
 * gives the reservation back) and the stream errors. The idle timer runs while a read waits for bytes; the total
 * timer runs until the body is complete or stopped.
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

  const stop = (): void => {
    stopped = true;
    clearTimeout(idle);
    clearTimeout(total);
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
      c.enqueue(part.value);
    },
    cancel(reason) {
      stop();
      return reader.cancel(reason);
    },
  });

  return { stream, expired: () => expired, stop };
}
