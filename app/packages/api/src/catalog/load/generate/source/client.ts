// The one HTTP door of the generator: serial per source, paused, cached on disk, retried on 429 and 5xx (TE-12).
// Every answer keeps its URL and its retrieval time, so every value can cite its source (DM-BES-06, P-08).
import { createHash } from "node:crypto";
import {
  ASKED_WAIT_MAX_MS,
  FEED_PAUSE_MS,
  REQUEST_TIMEOUT_MS,
  RETRY,
  USER_AGENT,
  askedWaitMs,
  backoffMs,
  isRetryableStatus,
} from "./policy.ts";
import type { FeedName } from "./policy.ts";

export interface CacheStore {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
}

export interface HttpResponse {
  readonly status: number;
  text(): Promise<string>;
  /** The Retry-After header as sent (seconds or a date), or null when the answer has none. */
  readonly retryAfter?: string | null;
}

export interface ClientDeps {
  readonly fetch: (
    url: string,
    init: { headers: Record<string, string>; signal: AbortSignal },
  ) => Promise<HttpResponse>;
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => Date;
  readonly cache: CacheStore;
}

/** One answer: its JSON, the URL it came from and the time it was retrieved (the time of the first retrieval). */
export interface Fetched {
  readonly url: string;
  readonly data: unknown;
  readonly retrievedAt: string;
  readonly cached: boolean;
}

export interface FeedClient {
  getJson(feed: FeedName, url: string): Promise<Fetched>;
}

/** A source that did not answer after all attempts, or refused the request. Callers record it; nothing is dropped (P-10). */
export class FeedError extends Error {
  constructor(
    readonly feed: FeedName,
    readonly url: string,
    readonly failure: number | "network" | "invalid-json",
    readonly attempts: number,
  ) {
    super(`${feed} request failed after ${attempts} attempt(s): ${String(failure)}`);
    this.name = "FeedError";
  }
}

interface Stored {
  readonly url: string;
  readonly retrievedAt: string;
  readonly data: unknown;
}

/** Cache key: the feed and a hash of the full URL (the query of a SPARQL request is long). */
export function cacheKey(feed: FeedName, url: string): string {
  return `${feed}-${createHash("sha256").update(url).digest("hex")}`;
}

type Attempt =
  | { readonly status: number; readonly text: string; readonly retryAfter: string | null }
  | "network";

async function attemptOnce(deps: ClientDeps, url: string): Promise<Attempt> {
  try {
    const response = await deps.fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return {
      status: response.status,
      text: await response.text(),
      retryAfter: response.retryAfter ?? null,
    };
  } catch {
    return "network";
  }
}

/** Parses a 2xx body; `undefined` when it is not JSON (a rate-limit page can come with a 200 status). */
function parseBody(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const HTTP_SUCCESS_FROM = 200;
const HTTP_SUCCESS_BELOW = 300;

const isSuccess = (status: number) => status >= HTTP_SUCCESS_FROM && status < HTTP_SUCCESS_BELOW;

/** One request with its retries. The lane serializes calls, and each attempt is followed by the feed's pause. */
async function fetchWithRetries(deps: ClientDeps, feed: FeedName, url: string): Promise<Fetched> {
  let failure: number | "network" | "invalid-json" = "network";
  for (let attempt = 1; attempt <= RETRY.maxAttempts; attempt++) {
    const outcome = await attemptOnce(deps, url);
    await deps.sleep(FEED_PAUSE_MS[feed]);
    const retryAfter = outcome === "network" ? null : outcome.retryAfter;
    if (outcome !== "network" && isSuccess(outcome.status)) {
      const data = parseBody(outcome.text);
      if (data !== undefined) {
        const retrievedAt = deps.now().toISOString();
        const stored: Stored = { url, retrievedAt, data };
        await deps.cache.set(cacheKey(feed, url), JSON.stringify(stored));
        return { url, data, retrievedAt, cached: false };
      }
      failure = "invalid-json";
    } else if (outcome !== "network") {
      if (!isRetryableStatus(outcome.status))
        throw new FeedError(feed, url, outcome.status, attempt);
      failure = outcome.status;
    } else {
      failure = "network";
    }
    // A server that asks for a longer wait is obeyed; a wait beyond the cap is a failure now, not an hour of silence.
    const asked = askedWaitMs(retryAfter);
    if (asked !== undefined && asked > ASKED_WAIT_MAX_MS[feed]) {
      throw new FeedError(feed, url, failure, attempt);
    }
    if (attempt < RETRY.maxAttempts) await deps.sleep(Math.max(backoffMs(attempt), asked ?? 0));
  }
  throw new FeedError(feed, url, failure, RETRY.maxAttempts);
}

/** Creates the client: a cache hit answers without a request; a miss waits its turn in the feed's lane. */
export function createFeedClient(deps: ClientDeps): FeedClient {
  const lanes = new Map<FeedName, Promise<unknown>>();
  const inLane = <T>(feed: FeedName, task: () => Promise<T>): Promise<T> => {
    const run = (lanes.get(feed) ?? Promise.resolve()).then(task);
    lanes.set(
      feed,
      run.catch(() => undefined),
    );
    return run;
  };
  return {
    async getJson(feed, url) {
      const hit = await deps.cache.get(cacheKey(feed, url));
      if (hit !== undefined) {
        const stored = JSON.parse(hit) as Stored;
        return {
          url: stored.url,
          data: stored.data,
          retrievedAt: stored.retrievedAt,
          cached: true,
        };
      }
      return inLane(feed, () => fetchWithRetries(deps, feed, url));
    },
  };
}
