import type { Context, MiddlewareHandler } from "hono";
import type { AuthEnv } from "./auth-env";
import { createUploadGate, type UploadGate } from "./upload-queue";
import { rateLimited } from "./write-limit";

/** The gate of this process, shared by every photo-holding route. */
export const UPLOAD_GATE: UploadGate = createUploadGate();

/** How many bytes a request reserves: `factor` times its declared length, or times `largest` when the length is unknown. */
export interface WeightRule {
  factor: number;
  largest: number;
  /** A declared length at or below this reserves nothing (small MCP messages). */
  floor?: number;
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
 */
export function bodyWeight(c: Context, rule: WeightRule): number | undefined {
  const declared = declaredLength(c);
  if (declared === undefined) return rule.factor * rule.largest;
  if (declared <= (rule.floor ?? 0) || declared > rule.largest) return undefined;
  return rule.factor * declared;
}

/** Marks a call made inside this process: the outer request already holds its bytes (set by the environment, never by a header). */
export const INTERNAL_CALL = Symbol("internal-call");
export const INTERNAL_CALL_ENV: Readonly<Record<symbol, true>> = Object.freeze({
  [INTERNAL_CALL]: true as const,
});

export function isInternalCall(c: Context): boolean {
  return (c.env as unknown as Record<symbol, unknown> | undefined)?.[INTERNAL_CALL] === true;
}

/**
 * Holds the weight of a request while its handler runs, after sign-in (the account is known) and before the
 * body is read. A request without an account or without a weight passes; the route's own sign-in decides.
 */
export function uploadGate<E extends AuthEnv = AuthEnv>(
  weigh: (c: Context<E>) => number | undefined,
  options: {
    gate?: UploadGate;
    /** The answer of a refused request; the default is the JSON error `request.rate_limited` with Retry-After. */
    refuse?: (c: Context<E>, retryAfter: number) => Response;
  } = {},
): MiddlewareHandler<E> {
  const gate = options.gate ?? UPLOAD_GATE;
  const refuse =
    options.refuse ?? ((c: Context<E>, retryAfter: number) => rateLimited(c, retryAfter));
  return async (c, next) => {
    const account = c.get("account")?.id;
    if (account === undefined || isInternalCall(c)) return next();
    const bytes = weigh(c);
    if (bytes === undefined) return next();
    const admission = await gate.admit(account, bytes, c.req.raw.signal);
    if (!admission.admitted) return refuse(c, admission.retryAfter);
    try {
      await next();
    } finally {
      admission.release();
    }
  };
}
