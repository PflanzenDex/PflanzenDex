/** Time limits of a sent photo (NFR-12, issue 3459): a client that takes nothing for `idleMs`, or a read older than `totalMs`. */
export interface ReadStreamLimits {
  readonly idleMs: number;
  readonly totalMs: number;
}

/**
 * Starting values, assumptions and not measured: a phone on a weak connection takes a few MiB well inside half a minute
 * between two slices, and a photo of a few MiB is sent well inside two minutes.
 */
export const READ_STREAM_LIMITS: ReadStreamLimits = { idleMs: 30_000, totalMs: 120_000 };

/**
 * Passes the body through and calls `end` once the body is sent: at its last chunk, when the client cancels, when it takes
 * nothing for `idleMs`, or after `totalMs`. The last two fail the body, so the client sees a cut answer, never a short one.
 * The body is pulled only when the client takes a chunk (high water mark 0), so the lease counts the bytes not yet sent.
 */
export function releaseWhenSent(
  body: ReadableStream<Uint8Array>,
  end: () => void,
  limits: ReadStreamLimits = READ_STREAM_LIMITS,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let out: ReadableStreamDefaultController<Uint8Array> | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(idle);
    clearTimeout(total);
    end();
  };
  const fail = (reason: Error) => {
    const open = !finished;
    finish();
    if (!open) return;
    out?.error(reason);
    reader.cancel(reason).catch(() => undefined);
  };
  const arm = () => {
    clearTimeout(idle);
    idle = setTimeout(() => fail(new Error("photo read idle")), limits.idleMs);
  };
  const total = setTimeout(() => fail(new Error("photo read total")), limits.totalMs);
  arm();
  return new ReadableStream<Uint8Array>(
    {
      start(controller) {
        out = controller;
      },
      async pull(controller) {
        clearTimeout(idle);
        const next = await reader.read().catch((cause: unknown) => {
          fail(cause instanceof Error ? cause : new Error("photo read failed"));
          return undefined;
        });
        if (!next || finished) return;
        if (next.done) {
          finish();
          controller.close();
          return;
        }
        controller.enqueue(next.value);
        arm();
      },
      cancel(reason) {
        finish();
        return reader.cancel(reason).catch(() => undefined);
      },
    },
    { highWaterMark: 0 },
  );
}
