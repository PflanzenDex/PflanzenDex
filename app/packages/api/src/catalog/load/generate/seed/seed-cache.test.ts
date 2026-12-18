// US-BES-12, round 6 (#2968): a synonym enters a seed only when the generator cache holds a GBIF record that confirms it. Fixtures only.
import { describe, expect, it } from "vitest";
import type { SpeciesRow } from "../rows/row-types.ts";
import { cacheKey } from "../source/client.ts";
import type { CacheStore } from "../source/client.ts";
import { matchUrl, readSynonymRecords } from "./seed-cache.ts";

const DRACAENA = 11041822;

function memoryCache(entries: Readonly<Record<string, string>>): CacheStore {
  const store = new Map<string, string>(Object.entries(entries));
  return {
    get: async (key) => store.get(key),
    set: async (key, value) => {
      store.set(key, value);
    },
  };
}

function record(url: string, data: object, retrievedAt: string): string {
  return JSON.stringify({ url, retrievedAt, data });
}

function dracaena(synonyms: readonly string[]): SpeciesRow {
  return {
    nameKey: "dracaena trifasciata",
    gbifKey: DRACAENA,
    name: "Dracaena trifasciata",
    family: "Asparagaceae",
    familyDe: null,
    de: null,
    en: null,
    sources: [],
    synonyms,
    listedBy: [],
  };
}

describe("US-BES-12 synonym records", () => {
  it("US-BES-12: a synonym is verified only by its own GBIF record that says SYNONYM of the accepted key", async () => {
    const confirmed = "Sansevieria trifasciata";
    const other = "Sansevieria zeylanica";
    const cache = memoryCache({
      [cacheKey("gbif", matchUrl(confirmed))]: record(
        matchUrl(confirmed),
        { status: "SYNONYM", acceptedUsageKey: DRACAENA },
        "2026-12-17T08:00:00.000Z",
      ),
      [cacheKey("gbif", matchUrl(other))]: record(
        matchUrl(other),
        { status: "ACCEPTED", acceptedUsageKey: 1 },
        "2026-12-17T08:00:00.000Z",
      ),
    });
    const verified = await readSynonymRecords(cache, [
      dracaena([confirmed, other, "Dracaena nowhere"]),
    ]);
    expect([...verified.entries()]).toEqual([
      [`${DRACAENA}|${confirmed}`, "2026-12-17T08:00:00.000Z"],
    ]);
  });
});
