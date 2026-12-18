// The per-source counts of the report (TE-12, #2967, US-POK-02, US-VAR-01): the German family names by the feed that cites
// them, the species by the collect source that lists them, and the cultivars by how they are tied to their species. The
// weak links are listed for review (a cultivar named only on a line of its species' article).
import type { Matched } from "../resolve/match.ts";
import type { CultivarOut, SpeciesRow } from "../rows/row-types.ts";

export const countBy = <T>(items: readonly T[], key: (t: T) => string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1;
  return out;
};

export interface FamilyBySource {
  /** The family item's German label or German taxon common name (Wikidata, CC0). */
  readonly wikidata: number;
  /** The German article title of the family item (de Wikipedia, CC BY-SA 4.0). */
  readonly wikipedia: number;
  /** No open source names the family in German: the name is null ("unbekannt"). */
  readonly none: number;
}

const WIKIDATA = "wikidata";
const WIKIPEDIA = "wikipedia";

export function familyBySource(species: readonly SpeciesRow[]): FamilyBySource {
  const counts = { wikidata: 0, wikipedia: 0, none: 0 };
  for (const s of species) {
    if (s.familyDe?.feed === WIKIDATA) counts.wikidata++;
    else if (s.familyDe?.feed === WIKIPEDIA) counts.wikipedia++;
    else counts.none++;
  }
  return counts;
}

/** The species rows that each collect source lists, counted once per species; the key names the role and the page. */
export function speciesByListing(species: readonly SpeciesRow[]): Record<string, number> {
  const keys = species.map(
    (s) => new Set(s.listedBy.map((l) => `${l.role} ${l.wiki} ${l.kind}: ${l.title}`)),
  );
  const out: Record<string, number> = {};
  for (const set of keys) for (const key of set) out[key] = (out[key] ?? 0) + 1;
  return out;
}

export interface WeakLink {
  readonly name: string;
  readonly species: string;
  readonly article: string | null;
}

/** The accepted name of every matched species by GBIF key: a species folded into the start list keeps its name here. */
export const namesByKey = (matched: readonly Matched[]): Map<number, string> =>
  new Map(matched.map((m) => [m.gbif.key, m.gbif.canonicalName] as const));

/** The cultivars whose only link to their species is a quoted name on a line of the species' article (for review). */
export function weakLinks(
  cultivars: readonly CultivarOut[],
  names: ReadonlyMap<number, string>,
): WeakLink[] {
  return cultivars
    .filter((c) => c.link === "species-article")
    .map((c) => ({
      name: c.name,
      species: names.get(c.speciesKey) ?? String(c.speciesKey),
      article: c.sources[0]?.url ?? null,
    }));
}
