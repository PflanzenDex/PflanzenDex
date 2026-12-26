// Request policy of the catalog generator (TE-12, #2967): one request at a time per source, a pause after each
// request, a generic user agent that names no project and no person, and retries on 429 and 5xx with a doubling wait
// (or the wait the server asks for in Retry-After). The numbers are the source operators' request limits (Wikimedia:
// at most one request per second for a bot without a token; GBIF: at most two in flight), not product values.
export type FeedName = "wikidata" | "wikipedia" | "gbif";

/** Pause after each network request, in ms. Wikidata and Wikipedia are served serially, one request per second. */
export const FEED_PAUSE_MS: Readonly<Record<FeedName, number>> = {
  wikidata: 1000,
  wikipedia: 1000,
  gbif: 150,
};

// Owner decision 2026-12-18 (issue 49): the project name and the repository URL, no contact address.
export const USER_AGENT = "PflanzenDex-catalog/1.0 (+https://github.com/PflanzenDex/PflanzenDex)";

export const RETRY = {
  maxAttempts: 5,
  baseBackoffMs: 2000,
  maxBackoffMs: 60_000,
} as const;

/**
 * The longest Retry-After the generator waits for, per source. Wikidata answers 429 with a long wait (round 5, owner decision
 * 2026-12-18: up to 300 s); the other sources keep the backoff cap. A longer wait is refused at once (P-10).
 */
export const ASKED_WAIT_MAX_MS: Readonly<Record<FeedName, number>> = {
  wikidata: 300_000,
  wikipedia: RETRY.maxBackoffMs,
  gbif: RETRY.maxBackoffMs,
};

export const REQUEST_TIMEOUT_MS = 30_000;

const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR_FROM = 500;
const BACKOFF_FACTOR = 2;

/** Whether a status is worth another attempt (429 and 5xx); any other failure status stops at once. */
export function isRetryableStatus(status: number): boolean {
  return status === TOO_MANY_REQUESTS || status >= SERVER_ERROR_FROM;
}

/** Wait before the next attempt after `failedAttempts` failures: doubling from the base, capped. */
export function backoffMs(failedAttempts: number): number {
  return Math.min(RETRY.maxBackoffMs, RETRY.baseBackoffMs * BACKOFF_FACTOR ** (failedAttempts - 1));
}

const SECONDS_ONLY = /^\d+$/u;
const MS_PER_SECOND = 1000;

/** The wait a Retry-After header asks for, in ms; undefined when it is absent or gives a date (not seconds). */
export function askedWaitMs(header: string | null): number | undefined {
  const text = header?.trim() ?? "";
  return SECONDS_ONLY.test(text) ? Number(text) * MS_PER_SECOND : undefined;
}
