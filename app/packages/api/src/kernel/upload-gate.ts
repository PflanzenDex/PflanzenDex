import type { Context, MiddlewareHandler, Next } from "hono";
import type { AuthEnv } from "./auth-env";
import { BODY_DEADLINE, guardBody, type DeadlineLimits } from "./body-deadline";
import { peekBody, replayed } from "./body-peek";
import { createUploadGate, UPLOAD_RETRY_AFTER_SECONDS, type UploadGate } from "./upload-queue";
import { rateLimited } from "./write-limit";

/** The gate of this process, shared by every photo-holding route. */
export const UPLOAD_GATE: UploadGate = createUploadGate();

/**
 * How many bytes a request reserves: `factor` times its declared length, or times `largest` when the length is unknown.
 * A reservation is at least `minimum` (a photo holds its whole upload limit at least, NFR-12).
 */
export interface WeightRule {
  factor: number;
  largest: number;
  /** A declared length at or below this reserves nothing (small MCP messages). */
  floor?: number;
  minimum?: number;
}

/** The declared length, or undefined for a chunked body or a length that is not a number. */
function declaredLength(c: Context): number | undefined {
  if (c.req.header("transfer-encoding") !== undefined) return undefined;
  const raw = c.req.header("content-length");
  return raw !== undefined && /^\d+$/.test(raw) ? Number(raw) : undefined;
}

/**
 * The bytes to reserve for a request, from its headers only (the body stays unread).
 * A declared length above `largest` reserves nothing: the body limit answers 413 at once.
 * An unknown length reserves the largest body.
 */
export function bodyWeight(c: Context, rule: WeightRule): number | undefined {
  const declared = declaredLength(c);
  const minimum = rule.minimum ?? 0;
  if (declared === undefined) return Math.max(minimum, rule.factor * rule.largest);
  if (declared <= (rule.floor ?? 0) || declared > rule.largest) return undefined;
  return Math.max(minimum, rule.factor * declared);
}

/**
 * The weight of a JSON body that is parsed whole (NFR-12, issue 3459), measured in a fresh process with Hono, bodyLimit and
 * `c.req.json()` (scratchpad `measure-import.cjs`, peak RSS above the start): an 8 MiB import body with non-Latin-1 text
 * peaked at +43.5 MB (5.3 times the body), the ASCII variant at +42.8 MB (5.1 times), a 2 MiB preview body at +9.7 MB
 * (4.7 times). The factor 5.6 covers the worst measured case with a margin. At 5.6 times the 8 MiB import limit the
 * reservation is 44.8 MiB, within the 45 MiB account share (ACCOUNT_SHARE_BYTES). A body up to 1 MiB reserves nothing.
 */
const JSON_BODY_FACTOR = 5.6;
const JSON_BODY_FLOOR = 1024 * 1024;

/** The gate of a JSON body of at most `largest` bytes: it holds the body's weight while the handler reads and runs it. */
export function jsonBodyGate<E extends AuthEnv = AuthEnv>(
  largest: number,
  gate?: UploadGate,
): MiddlewareHandler<E> {
  return uploadGate<E>(
    (c) => bodyWeight(c, { factor: JSON_BODY_FACTOR, largest, floor: JSON_BODY_FLOOR }),
    { gate },
  );
}

/** Marks a call made inside this process: the outer request already holds its bytes (set by the environment, never by a header). */
export const INTERNAL_CALL = Symbol("internal-call");
export const INTERNAL_CALL_ENV: Readonly<Record<symbol, true>> = Object.freeze({
  [INTERNAL_CALL]: true as const,
});

export function isInternalCall(c: Context): boolean {
  return (c.env as unknown as Record<symbol, unknown> | undefined)?.[INTERNAL_CALL] === true;
}

/** The requests whose reservation is held right now, while their handler runs. */
const HOLDING = new WeakSet<object>();

/** True while the request of `c` holds its reservation: only then may an in-process call skip the gate. */
export function holdsUpload(c: Context): boolean {
  return HOLDING.has(c);
}

/** Replaces the body of the request with `body` (a buffer, or a stream that reads on demand). */
function withBody(c: Context, body: Uint8Array | ReadableStream<Uint8Array>): void {
  const init = body instanceof ReadableStream ? { body, duplex: "half" } : { body };
  c.req.raw = new Request(c.req.raw, init as RequestInit);
}

export interface GateOptions<E extends AuthEnv = AuthEnv> {
  gate?: UploadGate | undefined;
  /** The answer of a refused request; the default is the JSON error `request.rate_limited` with Retry-After. */
  refuse?: (c: Context<E>, retryAfter: number) => Response;
  /** A body of unknown length is read up to this many bytes, within the head's limit, before anything is reserved (MCP, NFR-12). */
  peek?: number;
  /** The receive deadlines of a held body; tests inject small ones. */
  deadline?: Partial<DeadlineLimits>;
}

/** What a request reserves: its account, its bytes and the body its guard wraps (null when it has none). */
interface Ask {
  account: string;
  bytes: number;
  source: ReadableStream<Uint8Array> | null;
}

/** The settings of the gate that holds a request. */
interface Hold<E extends AuthEnv> {
  gate: UploadGate;
  limits: DeadlineLimits;
  refuse: (c: Context<E>, retryAfter: number) => Response;
}

/**
 * Reserves the bytes of `ask` and runs the handler with them held. A body that stalls, trickles below its receive
 * window (NFR-12, issue 3482) or does not arrive within its total limit is refused as a full gate refuses, also when
 * the handler swallowed the read error.
 */
async function holdRequest<E extends AuthEnv>(c: Context<E>, next: Next, ask: Ask, h: Hold<E>) {
  const admission = await h.gate.admit(ask.account, ask.bytes, c.req.raw.signal);
  if (!admission.admitted) return h.refuse(c, admission.retryAfter);
  const totalMs = admission.large ? h.limits.largeTotalMs : h.limits.totalMs;
  const guard =
    ask.source === null
      ? undefined
      : guardBody(ask.source, { idleMs: h.limits.idleMs, totalMs, window: h.limits.window }, () =>
          admission.release(),
        );
  if (guard !== undefined) withBody(c, guard.stream);
  HOLDING.add(c);
  try {
    await next();
  } catch (error) {
    if (guard === undefined || !guard.expired()) throw error;
  } finally {
    HOLDING.delete(c);
    guard?.stop();
    admission.release();
  }
  if (guard?.expired()) c.res = h.refuse(c, UPLOAD_RETRY_AFTER_SECONDS);
  return undefined;
}

/**
 * Holds the weight of a request while its handler runs, after sign-in (the account is known) and before the body is
 * read. A request without an account or without a weight passes; the route's own sign-in decides. A body of unknown
 * length is first read up to `peek` bytes (MCP): a body that ends within them reserves nothing.
 */
export function uploadGate<E extends AuthEnv = AuthEnv>(
  weigh: (c: Context<E>) => number | undefined,
  options: GateOptions<E> = {},
): MiddlewareHandler<E> {
  const h: Hold<E> = {
    gate: options.gate ?? UPLOAD_GATE,
    limits: { ...BODY_DEADLINE, ...options.deadline },
    refuse: options.refuse ?? ((c: Context<E>, retryAfter: number) => rateLimited(c, retryAfter)),
  };
  return async (c, next) => {
    const account = c.get("account")?.id;
    if (account === undefined || isInternalCall(c)) return next();
    const body = c.req.raw.body;
    if (options.peek === undefined || body === null || declaredLength(c) !== undefined) {
      const bytes = weigh(c);
      return bytes === undefined
        ? next()
        : holdRequest(c, next, { account, bytes, source: body }, h);
    }
    const head = await peekBody(
      body,
      options.peek,
      { idleMs: h.limits.idleMs, totalMs: h.limits.headTotalMs },
      account,
    );
    if (head.state === "ended") {
      withBody(c, head.bytes);
      return next();
    }
    if (head.state !== "longer") return h.refuse(c, UPLOAD_RETRY_AFTER_SECONDS);
    const replay = replayed(head.chunks, head.rest);
    const bytes = weigh(c);
    if (bytes === undefined) {
      withBody(c, replay);
      return next();
    }
    return holdRequest(c, next, { account, bytes, source: replay }, h);
  };
}
