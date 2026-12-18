// US-BES-12, round 6 (#2968): the source objects of a seed row, built from the cited values of the normalized catalog.
// A value without a licence or a retrieval day has no source, so the seed writes it as null (catalog-seed-format, "Sources").
import { GBIF_LICENSE } from "../resolve/match.ts";
import type { Cited } from "../resolve/names.ts";

export interface SeedSource {
  readonly source: string;
  readonly url: string;
  readonly license: string;
  readonly retrievedOn: string;
  readonly items?: readonly string[];
}

/** A cited value that the seed writes, with the source that states it. */
export interface Sourced {
  readonly value: string;
  readonly source: SeedSource;
}

const GBIF_SPECIES_PAGE = "https://www.gbif.org/species";
const DAY_LENGTH = 10;

// The feeds a cited value can name (the sources of the normalized catalog), for comparisons.
export const FEED_GBIF: Cited["feed"] = "gbif";
export const FEED_WIKIPEDIA: Cited["feed"] = "wikipedia";

/** The calendar day of an ISO time stamp, as the seed format writes it (YYYY-MM-DD). */
export function dayOf(retrievedAt: string): string {
  return retrievedAt.slice(0, DAY_LENGTH);
}

/** The source of a cited value, or null when the value has no licence or no retrieval day. */
export function citedSource(cited: Cited | null): SeedSource | null {
  if (!cited || !cited.license || !cited.retrievedAt) return null;
  return {
    source: cited.feed,
    url: cited.url,
    license: cited.license,
    retrievedOn: dayOf(cited.retrievedAt),
  };
}

/** A cited value with its source, or null when the value has no source (the seed then writes null). */
export function sourced(cited: Cited | null): Sourced | null {
  const source = citedSource(cited);
  return cited && source ? { value: cited.value, source } : null;
}

/** The GBIF species page of an accepted key: the record that states the species, its family and its synonyms (as V001 cites). */
export function gbifRecordSource(gbifKey: number, retrievedOn: string): SeedSource {
  return {
    source: "gbif",
    url: `${GBIF_SPECIES_PAGE}/${gbifKey}`,
    license: GBIF_LICENSE,
    retrievedOn,
  };
}

/** One synonym of a species, stated by the GBIF record of the accepted key (the list value keeps one item per source object). */
export function synonymSource(gbifKey: number, retrievedOn: string, synonym: string): SeedSource {
  return { ...gbifRecordSource(gbifKey, retrievedOn), items: [synonym] };
}
