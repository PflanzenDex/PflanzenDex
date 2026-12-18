// US-POK-02: the generator reads the open sources politely and keeps every answer with its URL and retrieval time.
// The tests use a fake clock, a scripted fetch and an in-memory cache: no network, no real waiting.
import { describe, expect, it } from "vitest";
import { FeedError, cacheKey, createFeedClient } from "./client.ts";
import type { CacheStore, ClientDeps, HttpResponse } from "./client.ts";
import { FEED_PAUSE_MS, USER_AGENT, backoffMs } from "./policy.ts";

const memoryCache = (): CacheStore & { readonly entries: Map<string, string> } => {
  const entries = new Map<string, string>();
  return {
    entries,
    async get(key) {
      return entries.get(key);
    },
    async set(key, value) {
      entries.set(key, value);
    },
  };
};

type Step =
  { readonly status: number; readonly body: string; readonly retryAfter?: string } | "network";

/** A fetch that gives the steps in order, then the last step again; it records every call and its headers. */
function scripted(steps: readonly Step[]) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetch = async (
    url: string,
    init: { headers: Record<string, string> },
  ): Promise<HttpResponse> => {
    calls.push({ url, headers: init.headers });
    const step = steps[Math.min(calls.length - 1, steps.length - 1)];
    if (step === undefined || step === "network") throw new TypeError("fetch failed");
    return {
      status: step.status,
      text: async () => step.body,
      retryAfter: step.retryAfter ?? null,
    };
  };
  return { calls, fetch };
}

function deps(fetch: ClientDeps["fetch"], cache: CacheStore) {
  const sleeps: number[] = [];
  const clock: ClientDeps = {
    fetch,
    cache,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    now: () => new Date("2026-12-18T10:00:00.000Z"),
  };
  return { clock, sleeps };
}

describe("US-POK-02 source client", () => {
  it("answers a cached URL without any request", async () => {
    const cache = memoryCache();
    const url = "https://api.gbif.org/v1/species/match?name=Monstera%20deliciosa&strict=false";
    cache.entries.set(
      cacheKey("gbif", url),
      JSON.stringify({ url, retrievedAt: "2026-12-01T00:00:00.000Z", data: { usageKey: 1 } }),
    );
    const { calls, fetch } = scripted([{ status: 200, body: "{}" }]);
    const { clock } = deps(fetch, cache);
    const got = await createFeedClient(clock).getJson("gbif", url);
    expect(calls).toHaveLength(0);
    expect(got).toEqual({
      url,
      data: { usageKey: 1 },
      retrievedAt: "2026-12-01T00:00:00.000Z",
      cached: true,
    });
  });

  it("stores a fresh answer with its URL and retrieval time, and sends the bot user agent", async () => {
    const cache = memoryCache();
    const { calls, fetch } = scripted([{ status: 200, body: '{"usageKey":2868241}' }]);
    const { clock, sleeps } = deps(fetch, cache);
    const url = "https://api.gbif.org/v1/species/2868241";
    const got = await createFeedClient(clock).getJson("gbif", url);
    expect(got).toEqual({
      url,
      data: { usageKey: 2868241 },
      retrievedAt: "2026-12-18T10:00:00.000Z",
      cached: false,
    });
    expect(calls[0]?.headers["user-agent"]).toBe(USER_AGENT);
    expect(sleeps).toEqual([FEED_PAUSE_MS.gbif]);
    expect(JSON.parse(cache.entries.get(cacheKey("gbif", url)) ?? "{}")).toMatchObject({ url });
  });

  it("retries a rate-limit status with a backoff and then keeps the answer", async () => {
    const cache = memoryCache();
    const { calls, fetch } = scripted([
      { status: 429, body: "slow down" },
      { status: 200, body: "[1]" },
    ]);
    const { clock, sleeps } = deps(fetch, cache);
    const got = await createFeedClient(clock).getJson(
      "wikipedia",
      "https://de.wikipedia.org/w/api.php?x=1",
    );
    expect(got.data).toEqual([1]);
    expect(calls).toHaveLength(2);
    expect(sleeps).toEqual([FEED_PAUSE_MS.wikipedia, backoffMs(1), FEED_PAUSE_MS.wikipedia]);
  });

  it("waits the time a Retry-After header asks for when it is longer than the backoff (US-POK-02)", async () => {
    const cache = memoryCache();
    const { fetch } = scripted([
      { status: 429, body: "slow down", retryAfter: "7" },
      { status: 200, body: "[1]" },
    ]);
    const { clock, sleeps } = deps(fetch, cache);
    await createFeedClient(clock).getJson("gbif", "https://api.gbif.org/v1/species/match?name=x");
    expect(sleeps).toEqual([FEED_PAUSE_MS.gbif, 7000, FEED_PAUSE_MS.gbif]);
  });

  it("keeps the backoff when Retry-After gives a date, not seconds (US-POK-02)", async () => {
    const cache = memoryCache();
    const { fetch } = scripted([
      { status: 429, body: "slow down", retryAfter: "Thu, 17 Dec 2026 23:51:37 GMT" },
      { status: 200, body: "[1]" },
    ]);
    const { clock, sleeps } = deps(fetch, cache);
    await createFeedClient(clock).getJson("gbif", "https://api.gbif.org/v1/species/match?name=x");
    expect(sleeps).toEqual([FEED_PAUSE_MS.gbif, backoffMs(1), FEED_PAUSE_MS.gbif]);
  });

  it("refuses at once a Retry-After longer than the cap, with its status and attempt (P-10)", async () => {
    const cache = memoryCache();
    const { calls, fetch } = scripted([{ status: 429, body: "", retryAfter: "3600" }]);
    const { clock } = deps(fetch, cache);
    await expect(
      createFeedClient(clock).getJson("gbif", "https://api.gbif.org/v1/species/match?name=x"),
    ).rejects.toMatchObject({ failure: 429, attempts: 1 });
    expect(calls).toHaveLength(1);
  });

  it("waits up to 300 s for a Wikidata Retry-After, as the server asks (US-POK-02)", async () => {
    const cache = memoryCache();
    const { fetch } = scripted([
      { status: 429, body: "slow down", retryAfter: "300" },
      { status: 200, body: "[1]" },
    ]);
    const { clock, sleeps } = deps(fetch, cache);
    await createFeedClient(clock).getJson("wikidata", "https://query.wikidata.org/sparql?query=x");
    expect(sleeps).toEqual([FEED_PAUSE_MS.wikidata, 300_000, FEED_PAUSE_MS.wikidata]);
  });

  it("refuses at once a Wikidata Retry-After above 300 s, with its status and attempt (US-POK-02, P-10)", async () => {
    const cache = memoryCache();
    const { calls, fetch } = scripted([{ status: 429, body: "", retryAfter: "301" }]);
    const { clock } = deps(fetch, cache);
    await expect(
      createFeedClient(clock).getJson("wikidata", "https://query.wikidata.org/sparql?query=x"),
    ).rejects.toMatchObject({ failure: 429, attempts: 1 });
    expect(calls).toHaveLength(1);
  });

  it("retries a 200 answer that is not JSON (a rate-limit page), as a failed attempt", async () => {
    const cache = memoryCache();
    const { calls, fetch } = scripted([
      { status: 200, body: "You are making too many requests" },
      { status: 200, body: '{"ok":true}' },
    ]);
    const { clock } = deps(fetch, cache);
    const got = await createFeedClient(clock).getJson(
      "wikidata",
      "https://www.wikidata.org/w/api.php?x=2",
    );
    expect(got.data).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it("refuses a client error at once, with its status and one attempt (P-10: recorded, not swallowed)", async () => {
    const { calls, fetch } = scripted([{ status: 404, body: "" }]);
    const { clock } = deps(fetch, memoryCache());
    const error = await createFeedClient(clock)
      .getJson("gbif", "https://api.gbif.org/v1/species/0")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FeedError);
    expect(error).toMatchObject({ feed: "gbif", failure: 404, attempts: 1 });
    expect(calls).toHaveLength(1);
  });

  it("gives up after five failed attempts on network errors, as a source error", async () => {
    const { calls, fetch } = scripted(["network"]);
    const { clock } = deps(fetch, memoryCache());
    const error = await createFeedClient(clock)
      .getJson("wikidata", "https://www.wikidata.org/w/api.php?x=3")
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ feed: "wikidata", failure: "network", attempts: 5 });
    expect(calls).toHaveLength(5);
  });

  it("does not store a failed answer, so a later run asks again", async () => {
    const cache = memoryCache();
    const { fetch } = scripted([{ status: 500, body: "" }]);
    const { clock } = deps(fetch, cache);
    await createFeedClient(clock)
      .getJson("gbif", "https://api.gbif.org/v1/species/9")
      .catch(() => undefined);
    expect(cache.entries.size).toBe(0);
  });
});
