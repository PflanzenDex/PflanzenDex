// Stage 3b, cultivars (TE-12, #2967, US-VAR-01/02): a well-documented variegated cultivar gets its own entry, linked to
// its species (Monstera deliciosa and Monstera deliciosa 'Albo Variegata' are two entries of one family, owner 2026-12-17).
// A cultivar needs a Wikidata item of the cultivar kind with a quoted name, a Wikipedia article (documented), a variegation
// marker in the names or texts, and an accepted species of this run. Trade names are not added: no source cites them (P-08).
import { normalize } from "@pflanzendex/core";
import {
  WIKIDATA_LICENSE,
  cultivarIdsOfGenera,
  cultivarIdsOfHouseplantParents,
  itemFacts,
  lookupItem,
} from "../collect/wikidata.ts";
import type { ItemFacts } from "../collect/wikidata.ts";
import { WIKIPEDIA_LICENSE, articleUrl } from "../collect/wikipedia.ts";
import type { FeedClient } from "../source/client.ts";
import { nameKey, readName, speciesText } from "../identity.ts";
import type { NameParts } from "../identity.ts";
import { commonName } from "./names.ts";
import type { Cited } from "./names.ts";
import type { Matched } from "./match.ts";

/** Words that mark a variegated cultivar (English and German texts; a marker in a name or text, never a guess). */
export const VARIEGATION_MARKER = /variegat|albo|panach|gescheckt|buntbl/iu;

export type CultivarSkipReason =
  | "no-latin-name"
  | "not-cultivar-name"
  | "species-not-matched"
  | "not-documented"
  | "not-variegated"
  | "other-species-named";

/**
 * How a cultivar is tied to its species: "wikidata" (its item's taxon name carries the species), "cultivar-page" (its own
 * article title carries the species), "species-article" (a quoted name on a line of the species' article; the variegation
 * marker is line-level, so this link is weak and reviewed).
 */
export type CultivarLink = "wikidata" | "cultivar-page" | "species-article";

export interface CultivarRow {
  readonly name: string;
  readonly parts: NameParts;
  readonly link: CultivarLink;
  /** The GBIF accepted usage key of the species this cultivar belongs to. */
  readonly speciesKey: number;
  /** The Wikidata item, or null for a cultivar that only a Wikipedia article names. */
  readonly wikidataId: string | null;
  readonly de: Cited | null;
  readonly en: Cited | null;
  readonly sources: readonly Cited[];
  readonly marker: string;
}

export interface CultivarSkip {
  readonly name: string;
  readonly reason: CultivarSkipReason;
  /** The Wikidata Q-id, or `lang:title` of the article the reason is about. */
  readonly wikidataId: string;
}

export interface CultivarRun {
  readonly cultivars: readonly CultivarRow[];
  readonly skipped: readonly CultivarSkip[];
  readonly examined: number;
}

const speciesKeyOf = (parts: NameParts): string => normalize(speciesText(parts));

const wikipediaSources = (item: ItemFacts): Cited[] => {
  const out: Cited[] = [];
  for (const lang of ["en", "de"] as const) {
    const title = item.sitelinks[lang === "en" ? "enwiki" : "dewiki"];
    if (!title) continue;
    out.push({
      value: title,
      feed: "wikipedia",
      url: articleUrl(lang, title),
      license: WIKIPEDIA_LICENSE,
      retrievedAt: item.retrievedAt,
    });
  }
  return out;
};

/** The variegation marker found in the item's names or texts, or null. */
function markerOf(item: ItemFacts): string | null {
  const texts: string[] = [
    item.taxonName ?? "",
    ...Object.values(item.labels),
    ...Object.values(item.descriptions),
    ...Object.values(item.sitelinks),
  ].filter((text): text is string => typeof text === "string");
  for (const text of texts) {
    const hit = VARIEGATION_MARKER.exec(text);
    if (hit) return hit[0];
  }
  return null;
}

/** Judges one cultivar item; a row or the reason it is not one (recorded, P-10). */
function judge(
  item: ItemFacts,
  speciesByKey: ReadonlyMap<string, Matched>,
): CultivarRow | CultivarSkipReason {
  if (!item.taxonName) return "no-latin-name";
  const reading = readName(item.taxonName);
  if (reading.kind !== "name" || !reading.parts.cultivar) return "not-cultivar-name";
  const species = speciesByKey.get(speciesKeyOf(reading.parts));
  if (!species) return "species-not-matched";
  const sources = wikipediaSources(item);
  if (sources.length === 0) return "not-documented";
  const marker = markerOf(item);
  if (marker === null) return "not-variegated";
  const latinNames = [item.taxonName, nameKey(reading.parts)];
  return {
    name: reading.display,
    parts: reading.parts,
    link: "wikidata",
    speciesKey: species.gbif.key,
    wikidataId: item.id,
    de: commonName(item, "de", latinNames),
    en: commonName(item, "en", latinNames),
    sources: [
      {
        value: item.taxonName,
        feed: "wikidata",
        url: item.url,
        license: WIKIDATA_LICENSE,
        retrievedAt: item.retrievedAt,
      },
      ...sources,
    ],
    marker,
  };
}

/** Genera per cultivar SPARQL query (one VALUES list): fewer requests, so fewer 429 waits (round 5, polite pace). */
const GENUS_BATCH = 10;

/**
 * Runs stage 3b over the accepted species of this run. Cultivar items are read per batch of genera, GENUS_BATCH genera
 * per request, and the cultivar items whose parent is a houseplant (P171 -> P366) are read by their parent
 * (US-BES-12, US-VAR-01).
 */
export async function resolveCultivars(
  client: FeedClient,
  matched: readonly Matched[],
): Promise<CultivarRun> {
  const speciesByKey = new Map(matched.map((m) => [speciesKeyOf(m.parts), m] as const));
  const genera = [...new Set(matched.map((m) => m.parts.genus))];
  const cultivar = await lookupItem(client, "cultivar");
  const houseplant = await lookupItem(client, "houseplant");
  const ids: string[] = [];
  for (let i = 0; i < genera.length; i += GENUS_BATCH)
    ids.push(...(await cultivarIdsOfGenera(client, cultivar.id, genera.slice(i, i + GENUS_BATCH))));
  ids.push(...(await cultivarIdsOfHouseplantParents(client, cultivar.id, houseplant.id)));
  const items = await itemFacts(client, ids);

  const cultivars: CultivarRow[] = [];
  const skipped: CultivarSkip[] = [];
  for (const id of new Set(ids)) {
    const item = items.get(id);
    if (!item) {
      skipped.push({ name: id, reason: "no-latin-name", wikidataId: id });
      continue;
    }
    const verdict = judge(item, speciesByKey);
    if (typeof verdict === "string") {
      skipped.push({ name: item.taxonName ?? id, reason: verdict, wikidataId: id });
    } else {
      cultivars.push(verdict);
    }
  }
  return { cultivars, skipped, examined: new Set(ids).size };
}
