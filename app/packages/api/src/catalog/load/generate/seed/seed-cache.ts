// US-BES-12, round 6 (#2968): reads the GBIF synonym records of the generator cache (no network). A synonym is verified
// when its own match record says SYNONYM of the accepted key of its species; the record's read time gives the source day.
import { GBIF_MATCH } from "../resolve/match.ts";
import type { SpeciesRow } from "../rows/row-types.ts";
import { cacheKey } from "../source/client.ts";
import type { CacheStore } from "../source/client.ts";
import { synonymKey } from "./seed-model.ts";

const SYNONYM_STATUS = "SYNONYM";

/** A cache entry of the generator: the address, the read time and the GBIF match answer. */
interface StoredMatch {
  readonly retrievedAt: string;
  readonly data: { readonly status?: string; readonly acceptedUsageKey?: number };
}

/** The GBIF match address that the generator asked for a name (the same address as resolve/match.ts). */
export function matchUrl(name: string): string {
  return `${GBIF_MATCH}?name=${encodeURIComponent(name)}&strict=false`;
}

async function verifiedOf(
  cache: CacheStore,
  sp: SpeciesRow,
  syn: string,
): Promise<[string, string] | null> {
  const hit = await cache.get(cacheKey("gbif", matchUrl(syn)));
  if (hit === undefined) return null;
  const stored = JSON.parse(hit) as StoredMatch;
  const confirmed =
    stored.data.status === SYNONYM_STATUS && stored.data.acceptedUsageKey === sp.gbifKey;
  return confirmed ? [synonymKey(sp.gbifKey, syn), stored.retrievedAt] : null;
}

/** The synonyms that the cache confirms: `synonymKey(gbifKey, synonym)` to the time its record was read. */
export async function readSynonymRecords(
  cache: CacheStore,
  species: readonly SpeciesRow[],
): Promise<Map<string, string>> {
  const pairs = await Promise.all(
    species.flatMap((sp) => sp.synonyms.map((syn) => verifiedOf(cache, sp, syn))),
  );
  return new Map(pairs.filter((pair): pair is [string, string] => pair !== null));
}
