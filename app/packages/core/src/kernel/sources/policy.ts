// Pure rules for external sources (NFR-17). Numbers are starting values (assumption, decided by the PO), except
// the retry limits that the issue fixes: at most 5 attempts, backoff of at most 60 s on 429/5xx.
import type { ErrorCode } from "../error";
import type { SourceName } from "./types";
import { MS_PER_SECOND } from "../input/date";

const HTTP_SUCCESS_END = 300; // the first status code after the 2xx range
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR_FROM = 500;
const BACKOFF_GROWTH = 2; // every failed attempt doubles the wait

export const SOURCE_POLICY = {
  maxAttempts: 5,
  maxBackoffMs: 60_000,
  baseBackoffMs: 1_000,
  timeoutMs: 10_000,
  foundTtlMs: 7 * 24 * 3_600_000,
  notFoundTtlMs: 24 * 3_600_000,
  /** Minimum distance between two requests to the same source (throttling). */
  minIntervalMs: {
    wikipedia: 200,
    wikidata: 200,
    gbif: 100,
    opentree: 500,
    commons: 200,
  } satisfies Record<SourceName, number>,
} as const;

export type StatusClass = "ok" | "not_found" | "retry" | "rejected";
/** The class of a final refusal (other 4xx and 3xx): the answer is not cached and not retried. */
export const STATUS_CLASS_REJECTED: StatusClass = "rejected";

export function classifyStatus(status: number): StatusClass {
  if (status >= 200 && status < HTTP_SUCCESS_END) return "ok";
  if (status === 404) return "not_found";
  if (status === HTTP_TOO_MANY_REQUESTS || status >= HTTP_SERVER_ERROR_FROM) return "retry";
  return STATUS_CLASS_REJECTED;
}

/** Wait before the next attempt; `failedAttempt` counts from 1. A server hint (Retry-After) wins but is capped. */
export function backoffDelayMs(failedAttempt: number, retryAfterMs?: number): number {
  const exponential = SOURCE_POLICY.baseBackoffMs * BACKOFF_GROWTH ** (failedAttempt - 1);
  const wanted = retryAfterMs !== undefined && retryAfterMs >= 0 ? retryAfterMs : exponential;
  return Math.min(SOURCE_POLICY.maxBackoffMs, wanted);
}

/** `Retry-After` as seconds or HTTP date; undefined when absent or unreadable. */
export function parseRetryAfter(value: string | null, nowMs: number): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * MS_PER_SECOND);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - nowMs);
}

/** Error code once the attempts are used up. */
export function exhaustedCode(lastStatus: number | "timeout" | "network"): ErrorCode {
  if (lastStatus === "timeout") return "source.timeout";
  return lastStatus === HTTP_TOO_MANY_REQUESTS ? "source.rate_limited" : "source.unavailable";
}
