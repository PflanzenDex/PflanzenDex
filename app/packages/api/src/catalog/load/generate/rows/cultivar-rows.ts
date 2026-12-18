// Stage 5, dedupe of the cultivars (TE-12, #2967, US-VAR-01/02): a cultivar is one row under its own name key. Its species
// link must be a species row of this run or of the start list; a cultivar without one is recorded as unlinked, never written.
import type { Listing } from "../collect/listing.ts";
import { nameKey } from "../identity.ts";
import type { CultivarRow } from "../resolve/cultivars.ts";
import type { CultivarOut, FoldRecord, StartKeys } from "./row-types.ts";

interface CultivarDedupe {
  readonly cultivars: CultivarOut[];
  readonly folded: FoldRecord[];
  readonly unlinked: string[];
}

/**
 * `speciesKeys` are the GBIF accepted keys of the species rows of this run; `listed` holds the collect sources of every
 * matched species by its key, so a cultivar row carries the listing of its species.
 */
export function dedupeCultivars(
  cultivars: readonly CultivarRow[],
  speciesKeys: ReadonlySet<number>,
  start: StartKeys,
  listed: ReadonlyMap<number, readonly Listing[]>,
): CultivarDedupe {
  const nameOwner = new Map<string, string>();
  const folded: FoldRecord[] = [];
  const unlinked: string[] = [];
  const out: CultivarOut[] = [];
  for (const c of cultivars) {
    const key = nameKey(c.parts);
    const owner = nameOwner.get(key);
    if (owner !== undefined) {
      folded.push({ target: owner, folded: c.name, reason: "same-name-key" });
      continue;
    }
    if (!speciesKeys.has(c.speciesKey) && !start.gbifKeys.has(c.speciesKey)) {
      unlinked.push(c.name);
      continue;
    }
    nameOwner.set(key, c.name);
    out.push({
      nameKey: key,
      name: c.name,
      speciesKey: c.speciesKey,
      wikidataId: c.wikidataId,
      de: c.de,
      en: c.en,
      sources: c.sources,
      marker: c.marker,
      link: c.link,
      listedBy: listed.get(c.speciesKey) ?? [],
    });
  }
  return { cultivars: out, folded, unlinked };
}
