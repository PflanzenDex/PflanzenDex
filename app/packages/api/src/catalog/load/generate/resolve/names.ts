// Stage 3, names (TE-12, #2967, US-POK-02): the German and English common name and the German family name.
// Every value keeps the source it cites (URL, licence, retrieval time). A value without a citable source stays null (P-08).
// The family name comes from open sources only: the German label or the German taxon common name (P1843) of the family
// item (Wikidata, CC0), else the German article title of that item (de Wikipedia, CC BY-SA 4.0).
import { normalize } from "@pflanzendex/core";
import { WIKIDATA_LICENSE, itemFacts, searchItemIds } from "../collect/wikidata.ts";
import type { ItemFacts } from "../collect/wikidata.ts";
import { WIKIPEDIA_LICENSE, articleUrl } from "../collect/wikipedia.ts";
import type { WikiLang } from "../collect/wikipedia.ts";
import type { FeedClient } from "../source/client.ts";
import type { Matched } from "./match.ts";

/** A value and the source it cites: the feed, the page or item address, its licence and the time it was read. */
export interface Cited {
  readonly value: string;
  readonly feed: "wikidata" | "wikipedia" | "gbif";
  readonly url: string;
  readonly license: string | null;
  readonly retrievedAt: string | null;
}

export interface RowNames {
  readonly de: Cited | null;
  readonly en: Cited | null;
  readonly familyDe: Cited | null;
}

/**
 * A common name is a text that is not a Latin name: no bracket (a disambiguation title), no quoted word (a cultivar or a
 * trade name), not the Latin name, and not starting with the genus of the candidate. The name rule is not used here: it
 * reads two-word English names ("Snake plant", "Peace lily") as species names. A Latin name of another taxon in a label
 * is not caught; its source says so, and the review checks it.
 */
export function isCommonName(value: string, latinNames: readonly string[]): boolean {
  const text = value.trim();
  if (text === "" || /[()[\]]|(^|\s)['‘"„]/u.test(text)) return false;
  const key = normalize(text);
  const first = normalize(text.split(/\s+/u)[0] ?? "");
  return latinNames.every(
    (latin) => normalize(latin) !== key && normalize(latin.split(/\s+/u)[0] ?? "") !== first,
  );
}

const wikidataCite = (value: string, item: ItemFacts): Cited => ({
  value,
  feed: "wikidata",
  url: item.url,
  license: WIKIDATA_LICENSE,
  retrievedAt: item.retrievedAt,
});

/** The label of the item in the language, else its article title in that Wikipedia; a value that is not a common name is skipped. */
export function commonName(
  item: ItemFacts | undefined,
  lang: WikiLang,
  latinNames: readonly string[],
): Cited | null {
  if (!item) return null;
  const label = item.labels[lang];
  if (label && isCommonName(label, latinNames)) return wikidataCite(label.trim(), item);
  const title = item.sitelinks[lang === "de" ? "dewiki" : "enwiki"];
  if (title && isCommonName(title, latinNames)) {
    return {
      value: title,
      feed: "wikipedia",
      url: articleUrl(lang, title),
      license: WIKIPEDIA_LICENSE,
      retrievedAt: item.retrievedAt,
    };
  }
  return null;
}

export interface FamilyNames {
  germanFor(latinFamily: string | null): Promise<Cited | null>;
}

/** The German family name of each Latin family of this run, read once per family (the cache lasts the run). */
export function createFamilyNames(client: FeedClient): FamilyNames {
  const known = new Map<string, Cited | null>();
  return {
    async germanFor(latinFamily) {
      if (latinFamily === null) return null;
      const cached = known.get(latinFamily);
      if (cached !== undefined) return cached;
      const found = await lookupFamily(client, latinFamily);
      known.set(latinFamily, found);
      return found;
    },
  };
}

/** The German label or the German taxon common name (P1843) of a family item, cited to the item (Wikidata, CC0). */
function wikidataFamilyName(item: ItemFacts, latinFamily: string): Cited | null {
  const label = item.labels.de;
  if (label && isCommonName(label, [latinFamily])) return wikidataCite(label.trim(), item);
  const common = item.commonNamesDe.find((name) => isCommonName(name, [latinFamily]));
  return common ? wikidataCite(common.trim(), item) : null;
}

/** The German article title of a family item (de Wikipedia, CC BY-SA 4.0), cited with its address and the read time. */
function articleFamilyName(item: ItemFacts, latinFamily: string): Cited | null {
  const title = item.sitelinks.dewiki;
  if (!title || !isCommonName(title, [latinFamily])) return null;
  return {
    value: title,
    feed: "wikipedia",
    url: articleUrl("de", title),
    license: WIKIPEDIA_LICENSE,
    retrievedAt: item.retrievedAt,
  };
}

/** The family items whose taxon name is exactly the family; Wikidata names are tried first, then the German articles. */
async function lookupFamily(client: FeedClient, latinFamily: string): Promise<Cited | null> {
  const ids = await searchItemIds(client, latinFamily);
  const items = await itemFacts(client, ids);
  const families = ids
    .map((id) => items.get(id))
    .filter((item): item is ItemFacts => item !== undefined && item.taxonName === latinFamily);
  for (const item of families) {
    const named = wikidataFamilyName(item, latinFamily);
    if (named) return named;
  }
  for (const item of families) {
    const named = articleFamilyName(item, latinFamily);
    if (named) return named;
  }
  return null;
}

/** The names of one matched species: the common names from its Wikidata item, the German family name from its family. */
export async function namesFor(
  row: Matched,
  items: ReadonlyMap<string, ItemFacts>,
  families: FamilyNames,
): Promise<RowNames> {
  const item = row.candidate.wikidataId ? items.get(row.candidate.wikidataId) : undefined;
  const latinNames: readonly string[] = [row.candidate.name, row.gbif.canonicalName];
  return {
    de: commonName(item, "de", latinNames),
    en: commonName(item, "en", latinNames),
    familyDe: await families.germanFor(row.gbif.family),
  };
}
