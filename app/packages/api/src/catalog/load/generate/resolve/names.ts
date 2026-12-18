// Stage 3, names (TE-12, #2967, US-POK-02): the German and English common name and the German family name.
// Every value keeps the source it cites (URL, licence, retrieval time). A value without a citable source stays null (P-08).
import { normalize } from "@pflanzendex/core";
import { START_SPECIES } from "../../start-species.ts";
import { WIKIDATA_LICENSE, itemFacts, searchItemIds } from "../collect/wikidata.ts";
import type { ItemFacts } from "../collect/wikidata.ts";
import { WIKIPEDIA_LICENSE, articleUrl } from "../collect/wikipedia.ts";
import type { WikiLang } from "../collect/wikipedia.ts";
import type { FeedClient } from "../source/client.ts";
import type { Matched } from "./match.ts";

/** A value and the source it cites. The start list is a project file: it has no licence of its own and no retrieval time. */
export interface Cited {
  readonly value: string;
  readonly feed: "wikidata" | "wikipedia" | "start-list" | "gbif";
  readonly url: string;
  readonly license: string | null;
  readonly retrievedAt: string | null;
}

export interface RowNames {
  readonly de: Cited | null;
  readonly en: Cited | null;
  readonly familyDe: Cited | null;
}

/** The start list is cited by its file on the dev branch; its licence is the repo's (LICENSE: all rights reserved). */
const START_LIST_URL =
  "https://github.com/PflanzenDex/PflanzenDex/blob/dev/app/packages/api/src/catalog/load/start-species.ts";
const START_LIST_LICENSE = "All rights reserved (PflanzenDex LICENSE)";

const START_FAMILIES = new Map<string, string>();
for (const row of START_SPECIES) {
  if (row.familyGerman) START_FAMILIES.set(row.familyLatin, row.familyGerman);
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

/**
 * The German family name: the start-list table first, then a Wikidata item whose taxon name is exactly the family. The
 * start list is cited as read at `retrievedAt`, the time of the run (P-08).
 */
export function createFamilyNames(client: FeedClient, retrievedAt: string): FamilyNames {
  const known = new Map<string, Cited | null>();
  return {
    async germanFor(latinFamily) {
      if (latinFamily === null) return null;
      const cached = known.get(latinFamily);
      if (cached !== undefined) return cached;
      const found = await lookupFamily(client, latinFamily, retrievedAt);
      known.set(latinFamily, found);
      return found;
    },
  };
}

async function lookupFamily(
  client: FeedClient,
  latinFamily: string,
  retrievedAt: string,
): Promise<Cited | null> {
  const listed = START_FAMILIES.get(latinFamily);
  if (listed) {
    return {
      value: listed,
      feed: "start-list",
      url: START_LIST_URL,
      license: START_LIST_LICENSE,
      retrievedAt,
    };
  }
  const ids = await searchItemIds(client, latinFamily);
  const items = await itemFacts(client, ids);
  for (const id of ids) {
    const item = items.get(id);
    if (!item || item.taxonName !== latinFamily) continue;
    const label = item.labels.de;
    if (label && isCommonName(label, [latinFamily])) return wikidataCite(label.trim(), item);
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
