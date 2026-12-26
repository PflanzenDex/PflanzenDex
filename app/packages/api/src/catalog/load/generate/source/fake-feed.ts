// A fake feed for the generator's tests: it answers by a part of the URL and fails loudly for a URL it does not know,
// so a test never reaches the network. A value that is a FeedError is thrown, which models a source that did not answer.
import type { FeedClient, Fetched } from "./client.ts";
import type { FeedName } from "./policy.ts";

export interface FakeFeed extends FeedClient {
  /** Every URL asked for, in order (a test checks that a cached answer asked for nothing). */
  readonly requested: string[];
}

export const FAKE_RETRIEVED_AT = "2026-12-18T10:00:00.000Z";

/** Answers each request with the value of the first key the URL contains. */
export function fakeFeed(answers: Readonly<Record<string, unknown>>): FakeFeed {
  const requested: string[] = [];
  return {
    requested,
    async getJson(feed: FeedName, url: string): Promise<Fetched> {
      requested.push(url);
      const key = Object.keys(answers).find((k) => url.includes(k));
      if (key === undefined) throw new Error(`no fake answer for ${feed} ${url}`);
      const value = answers[key];
      if (value instanceof Error) throw value;
      return { url, data: value, retrievedAt: FAKE_RETRIEVED_AT, cached: false };
    },
  };
}

/** Answers by a function of the parsed URL; a route that returns undefined is a request nobody expected (the test fails). */
export function routedFeed(route: (url: URL) => unknown): FakeFeed {
  const requested: string[] = [];
  return {
    requested,
    async getJson(feed: FeedName, url: string): Promise<Fetched> {
      requested.push(url);
      const data = route(new URL(url));
      if (data === undefined) throw new Error(`no route for ${feed} ${url}`);
      return { url, data, retrievedAt: FAKE_RETRIEVED_AT, cached: false };
    },
  };
}

/** A raw Wikidata entity as wbgetentities returns it, with the facts the generator reads (taxon name, kind, texts, sitelinks). */
export function wikidataEntity(
  id: string,
  facts: {
    readonly taxon?: string;
    readonly instanceOf?: string;
    readonly labels?: Readonly<Record<string, string>>;
    readonly descriptions?: Readonly<Record<string, string>>;
    readonly sitelinks?: Readonly<Record<string, string>>;
    /** German taxon common names (P1843, monolingual text in de). */
    readonly commonDe?: readonly string[];
  },
) {
  const texts = (m: Readonly<Record<string, string>> = {}) =>
    Object.fromEntries(Object.entries(m).map(([lang, value]) => [lang, { language: lang, value }]));
  return {
    id,
    labels: texts(facts.labels),
    descriptions: texts(facts.descriptions),
    sitelinks: Object.fromEntries(
      Object.entries(facts.sitelinks ?? {}).map(([site, title]) => [site, { site, title }]),
    ),
    claims: {
      ...(facts.taxon ? { P225: [{ mainsnak: { datavalue: { value: facts.taxon } } }] } : {}),
      ...(facts.instanceOf
        ? { P31: [{ mainsnak: { datavalue: { value: { id: facts.instanceOf } } } }] }
        : {}),
      ...(facts.commonDe
        ? {
            P1843: facts.commonDe.map((text) => ({
              mainsnak: { datavalue: { value: { text, language: "de" } } },
            })),
          }
        : {}),
    },
  };
}

/** The wbsearchentities and wbgetentities answers of a fixture world; a search term or an id it lacks gives no hit. */
export function wikidataRoute(
  searches: Readonly<Record<string, readonly string[]>>,
  entities: Readonly<Record<string, unknown>>,
): (url: URL) => unknown {
  return (url) => {
    const action = url.searchParams.get("action");
    if (action === "wbsearchentities") {
      const ids = searches[url.searchParams.get("search") ?? ""] ?? [];
      return { search: ids.map((id) => ({ id, label: url.searchParams.get("search") })) };
    }
    if (action === "wbgetentities") {
      const ids = (url.searchParams.get("ids") ?? "").split("|");
      return {
        entities: Object.fromEntries(
          ids.filter((id) => id in entities).map((id) => [id, entities[id]]),
        ),
      };
    }
    return undefined;
  };
}
