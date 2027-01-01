const MIB = 1024 * 1024;

/**
 * Bytes that requests holding a photo may hold together in this process (NFR-12, issue 3437).
 * The API container has 512 MiB: 512 − 180 (loaded API process) − 180 (one image decode) − 32 (headroom) = 120.
 */
export const UPLOAD_BUDGET_BYTES = 120 * MIB;
/** One account may hold 45 MiB (3 × the 15 MiB upload limit), so one account cannot take the whole budget. */
export const ACCOUNT_SHARE_BYTES = 45 * MIB;
/** A waiting request gives up after this time and answers 429. */
export const UPLOAD_WAIT_MS = 20_000;
/** At most this many requests wait in total; the next one is refused at once. */
export const UPLOAD_QUEUE_MAX = 32;
/** At most this many requests of one account wait; a flood from one account cannot fill the queue. */
export const UPLOAD_QUEUE_PER_ACCOUNT = 4;
/** Retry-After of a refused request, in seconds. */
export const UPLOAD_RETRY_AFTER_SECONDS = 10;

export interface GateOptions {
  budget?: number;
  accountShare?: number;
  waitMs?: number;
  queueMax?: number;
  queuePerAccount?: number;
  /** The clock in ms; tests inject one for the cool-down of large reservations. */
  now?: () => number;
}

export type Limits = Required<GateOptions>;

export function resolveLimits(options: GateOptions): Limits {
  return {
    budget: options.budget ?? UPLOAD_BUDGET_BYTES,
    accountShare: options.accountShare ?? ACCOUNT_SHARE_BYTES,
    waitMs: options.waitMs ?? UPLOAD_WAIT_MS,
    queueMax: options.queueMax ?? UPLOAD_QUEUE_MAX,
    queuePerAccount: options.queuePerAccount ?? UPLOAD_QUEUE_PER_ACCOUNT,
    now: options.now ?? Date.now,
  };
}
