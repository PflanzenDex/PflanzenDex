/**
 * Time limits of the S3 object store (NFR-12, issue 3459). A store that accepts a connection and never answers must not keep
 * an upload reservation until the connection breaks: every request ends within these limits and answers
 * `media.storage_unavailable`. The SDK's `requestTimeout` only warns by default, so the limits are set here.
 */

export interface S3Timeouts {
  /** Time to establish the connection (the SDK's connectionTimeout), in ms. */
  readonly connectMs: number;
  /** Time for one request until its answer, or until the upload is sent, in ms. The abort also ends the SDK's retries. */
  readonly requestMs: number;
  /** Time to read the body of a stored object, counted from its headers, in ms. */
  readonly bodyMs: number;
}

/**
 * Starting values, assumptions and not measured: a reservation is freed within about half a minute when the store stalls,
 * and a stored photo of a few MiB moves far inside 15 s on a normal connection.
 */
export const S3_TIMEOUTS: S3Timeouts = { connectMs: 5_000, requestMs: 15_000, bodyMs: 15_000 };

/**
 * Runs one request with an abort of its own after `ms`: the abort ends the request, its retries and an upload still being
 * sent. The timer stops when the answer has arrived, so a body read afterwards has its own limit (NFR-12).
 */
export async function timedRequest<T>(
  ms: number,
  act: (abortSignal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("object store request timeout")), ms);
  try {
    return await act(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

/** The body of a stored object: a Node stream with the SDK's byte reader. */
export interface ObjectBody {
  transformToByteArray(): Promise<Uint8Array>;
  destroy?(error: Error): unknown;
  on?(event: "error", listener: () => void): unknown;
}

/**
 * Frees the socket of a body that is not read (or not read in time). The error of the destroy gets a listener: the SDK
 * wraps a body that carries a response checksum in a stream of its own, and an 'error' that nobody listens to ends the
 * process (NFR-12, issue 3459).
 */
export function discardBody(body: ObjectBody, reason: Error): void {
  body.on?.("error", () => undefined);
  body.destroy?.(reason);
}

/**
 * Reads the body of a stored object within `ms`. A body still unread at the deadline is destroyed, so its socket is freed
 * and the read rejects (NFR-12).
 */
export async function readBody(body: ObjectBody, ms: number): Promise<Uint8Array> {
  const timer = setTimeout(() => discardBody(body, new Error("object body timeout")), ms);
  try {
    return await body.transformToByteArray();
  } finally {
    clearTimeout(timer);
  }
}
