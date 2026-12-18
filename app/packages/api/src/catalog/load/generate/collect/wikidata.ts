// Wikidata reads of the generator (TE-12, #2967): the items of a label (wbsearchentities), the items with has-use
// houseplant (SPARQL), the cultivar items of a genus and the facts of items (taxon name, labels, sitelinks). Wikidata
// data is CC0; every fact keeps the item URL and the retrieval time.
import type { FeedClient } from "../source/client.ts";

const API = "https://www.wikidata.org/w/api.php";
const SPARQL = "https://query.wikidata.org/sparql";
const BATCH_SIZE = 50;
const ITEM_ID = /^Q[1-9]\d*$/u;
const GENUS = /^[A-Z][a-z]+$/u;

export const WIKIDATA_LICENSE = "CC0-1.0";

export type Lang = "de" | "en";
export type Texts = Readonly<Partial<Record<Lang, string>>>;

/** The facts of a Wikidata item the generator uses; a missing value stays absent (P-08). */
export interface ItemFacts {
  readonly id: string;
  readonly url: string;
  readonly retrievedAt: string;
  readonly taxonName: string | null;
  readonly instanceOf: readonly string[];
  readonly labels: Texts;
  readonly descriptions: Texts;
  /** The German taxon common names (P1843, monolingual text in de); each value cites the item. */
  readonly commonNamesDe: readonly string[];
  readonly sitelinks: Readonly<Partial<Record<"dewiki" | "enwiki", string>>>;
}

export interface ItemRef {
  readonly id: string;
  readonly url: string;
  readonly retrievedAt: string;
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Rec) : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

export const itemUrl = (id: string): string => `https://www.wikidata.org/wiki/${id}`;

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** The item of a label, found by wbsearchentities: the exact English label wins, a missing item is an error (no guessing). */
export async function lookupItem(client: FeedClient, label: string): Promise<ItemRef> {
  const query = new URLSearchParams({
    action: "wbsearchentities",
    search: label,
    language: "en",
    uselang: "en",
    type: "item",
    limit: "20",
    format: "json",
  });
  const { data, retrievedAt } = await client.getJson("wikidata", `${API}?${query}`);
  const hits = list(rec(data).search).map(rec);
  const id = str(hits.find((h) => str(h.label)?.toLowerCase() === label.toLowerCase())?.id);
  if (!id || !ITEM_ID.test(id)) throw new Error(`Wikidata has no item with the label "${label}"`);
  return { id, url: itemUrl(id), retrievedAt };
}

/** Item ids of a search term (wbsearchentities, no label check); used for the family items. */
export async function searchItemIds(client: FeedClient, term: string): Promise<string[]> {
  const query = new URLSearchParams({
    action: "wbsearchentities",
    search: term,
    language: "en",
    uselang: "en",
    type: "item",
    limit: "10",
    format: "json",
  });
  const { data } = await client.getJson("wikidata", `${API}?${query}`);
  return list(rec(data).search)
    .map((h) => str(rec(h).id))
    .filter((id): id is string => id !== undefined && ITEM_ID.test(id));
}

async function sparqlIds(
  client: FeedClient,
  query: string,
): Promise<{ ids: string[]; retrievedAt: string }> {
  const { data, retrievedAt } = await client.getJson(
    "wikidata",
    `${SPARQL}?${new URLSearchParams({ format: "json", query })}`,
  );
  if (!("results" in rec(data))) throw new Error("Wikidata SPARQL answered without results");
  const ids = list(rec(rec(data).results).bindings)
    .map((b) => str(rec(rec(b).item).value) ?? "")
    .map((uri) => uri.slice(uri.lastIndexOf("/") + 1))
    .filter((id) => ITEM_ID.test(id));
  return { ids, retrievedAt };
}

/** Items with has-use (P366) the houseplant item: the houseplant list of Wikidata. */
export async function houseplantItemIds(
  client: FeedClient,
  houseplantId: string,
): Promise<string[]> {
  if (!ITEM_ID.test(houseplantId)) throw new Error(`not an item id: ${houseplantId}`);
  const { ids } = await sparqlIds(
    client,
    `SELECT ?item WHERE { ?item wdt:P366 wd:${houseplantId} . }`,
  );
  return ids;
}

/** Cultivar items whose taxon name starts with one of the genera: one SPARQL query for several genera (VALUES). */
export async function cultivarIdsOfGenera(
  client: FeedClient,
  cultivarId: string,
  genera: readonly string[],
): Promise<string[]> {
  if (!ITEM_ID.test(cultivarId) || genera.length === 0 || !genera.every((g) => GENUS.test(g)))
    throw new Error(`bad query input: ${cultivarId} (${genera.length} genera)`);
  const prefixes = genera.map((g) => `"${g} "`).join(" ");
  const query = `SELECT ?item WHERE { VALUES ?prefix { ${prefixes} } ?item wdt:P31 wd:${cultivarId} ; wdt:P225 ?name . FILTER(STRSTARTS(?name, ?prefix)) }`;
  const { ids } = await sparqlIds(client, query);
  return ids;
}

/** Cultivar items whose parent taxon (P171) is a houseplant item (P366): the cultivars of houseplants, whatever the genus. */
export async function cultivarIdsOfHouseplantParents(
  client: FeedClient,
  cultivarId: string,
  houseplantId: string,
): Promise<string[]> {
  if (!ITEM_ID.test(cultivarId) || !ITEM_ID.test(houseplantId))
    throw new Error(`bad query input: ${cultivarId} ${houseplantId}`);
  const { ids } = await sparqlIds(
    client,
    `SELECT DISTINCT ?item WHERE { ?item wdt:P31 wd:${cultivarId} ; wdt:P171 ?parent . ?parent wdt:P366 wd:${houseplantId} . }`,
  );
  return ids;
}

const langTexts = (v: unknown): Texts => {
  const out: Partial<Record<Lang, string>> = {};
  for (const lang of ["de", "en"] as const) {
    const value = str(rec(rec(v)[lang]).value);
    if (value) out[lang] = value;
  }
  return out;
};

const claimValues = (raw: Rec, prop: string): unknown[] =>
  list(rec(raw.claims)[prop]).map((c) => rec(rec(rec(c).mainsnak).datavalue).value);

function parseEntity(id: string, raw: Rec, retrievedAt: string): ItemFacts {
  const sitelinks: Partial<Record<"dewiki" | "enwiki", string>> = {};
  for (const site of ["dewiki", "enwiki"] as const) {
    const title = str(rec(rec(raw.sitelinks)[site]).title);
    if (title) sitelinks[site] = title;
  }
  return {
    id,
    url: itemUrl(id),
    retrievedAt,
    taxonName: str(claimValues(raw, "P225")[0]) ?? null,
    instanceOf: claimValues(raw, "P31").flatMap((v) => str(rec(v).id) ?? []),
    labels: langTexts(raw.labels),
    descriptions: langTexts(raw.descriptions),
    commonNamesDe: claimValues(raw, "P1843").flatMap((v) => {
      const text = str(rec(v).text)?.trim();
      return rec(v).language === "de" && text ? [text] : [];
    }),
    sitelinks,
  };
}

/** Facts of items in batches of 50 (the API limit); a missing item is absent from the map, not an error. */
export async function itemFacts(
  client: FeedClient,
  ids: readonly string[],
): Promise<Map<string, ItemFacts>> {
  const out = new Map<string, ItemFacts>();
  for (const batch of chunks([...new Set(ids)], BATCH_SIZE)) {
    const query = new URLSearchParams({
      action: "wbgetentities",
      ids: batch.join("|"),
      props: "labels|descriptions|sitelinks|claims",
      languages: "de|en",
      sitefilter: "dewiki|enwiki",
      format: "json",
    });
    const { data, retrievedAt } = await client.getJson("wikidata", `${API}?${query}`);
    for (const [id, raw] of Object.entries(rec(rec(data).entities))) {
      if (rec(raw).missing === undefined) out.set(id, parseEntity(id, rec(raw), retrievedAt));
    }
  }
  return out;
}
