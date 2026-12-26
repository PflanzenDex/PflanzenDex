// Stage 1, merge (TE-12, #2967, US-BES-12): the candidates of the collect sources by Wikidata item. An item with a taxon name
// keeps one entry with every reference and listing; a Wikipedia target that is no taxon, or a list page, is skipped with its
// reason (US-POK-02). The scope rule keeps a candidate only when a houseplant source lists it; the rest is skipped with its
// sources (P-10).
import type { FeedClient } from "../source/client.ts";
import type { CollectSkip, Candidate, SourceRef } from "./collect.ts";
import { isListPageTitle } from "./lists.ts";
import type { ReadPage } from "./lists.ts";
import { isHouseplantListed, listingKey, listingOfPage } from "./listing.ts";
import type { Listing } from "./listing.ts";
import { WIKIDATA_LICENSE } from "./wikidata.ts";
import type { ItemFacts } from "./wikidata.ts";
import { WIKIPEDIA_LICENSE, articleItemIds, articleUrl } from "./wikipedia.ts";
import type { WikiLang } from "./wikipedia.ts";

/** The candidates by Q-id (a Wikidata item with a taxon name). */
export type Merged = Map<
  string,
  { name: string; wikidataId: string | null; refs: SourceRef[]; listedBy: Listing[] }
>;

const pageKey = (lang: WikiLang, title: string) => `${lang}:${title}`;

/** The Wikidata item of each Wikipedia target (English and German articles), keyed by `lang:title`. */
export async function articleIdsOf(
  client: FeedClient,
  pages: readonly ReadPage[],
): Promise<Map<string, string>> {
  const articleIds = new Map<string, string>();
  for (const lang of ["en", "de"] as const) {
    const titles = pages.filter((p) => p.lang === lang).flatMap((p) => p.targets);
    for (const [title, id] of await articleItemIds(client, lang, titles)) {
      articleIds.set(pageKey(lang, title), id);
    }
  }
  return articleIds;
}

/** The name and Q-id a candidate starts with, when its first reference or listing arrives. */
interface Seed {
  readonly name: string;
  readonly wikidataId: string | null;
}

/** The candidate of a key, created with its seed when it is new. */
function entryOf(merged: Merged, key: string, seed: Seed) {
  const entry = merged.get(key) ?? { ...seed, refs: [], listedBy: [] };
  merged.set(key, entry);
  return entry;
}

/** Adds one reference to a candidate; the same URL is kept once, so a source is never cited twice. */
function addRef(merged: Merged, key: string, seed: Seed, ref: SourceRef): void {
  const entry = entryOf(merged, key, seed);
  if (!entry.refs.some((kept) => kept.url === ref.url)) entry.refs.push(ref);
}

/** Adds one listing (the page or item that lists the candidate); the same listing is kept once. */
function addListing(merged: Merged, key: string, seed: Seed, listing: Listing): void {
  const entry = entryOf(merged, key, seed);
  if (!entry.listedBy.some((kept) => listingKey(kept) === listingKey(listing))) {
    entry.listedBy.push(listing);
  }
}

const wikidataRef = (facts: ItemFacts): SourceRef => ({
  feed: "wikidata",
  title: facts.id,
  url: facts.url,
  license: WIKIDATA_LICENSE,
  retrievedAt: facts.retrievedAt,
});

const articleRef = (page: ReadPage, title: string): SourceRef => ({
  feed: "wikipedia",
  title,
  url: articleUrl(page.lang, title),
  license: WIKIPEDIA_LICENSE,
  retrievedAt: page.retrievedAt,
});

/** The houseplant items; an item without a taxon name is returned as a skip, never dropped silently (P-10). */
export function mergeItems(
  ids: readonly string[],
  items: ReadonlyMap<string, ItemFacts>,
  merged: Merged,
  listing: Listing,
): CollectSkip[] {
  const skipped: CollectSkip[] = [];
  for (const id of ids) {
    const facts = items.get(id);
    if (!facts?.taxonName) {
      skipped.push({ name: id, reason: "no-latin-name", source: "wikidata" });
      continue;
    }
    const seed = { name: facts.taxonName, wikidataId: id };
    addRef(merged, id, seed, wikidataRef(facts));
    addListing(merged, id, seed, listing);
  }
  return skipped;
}

/**
 * The Wikipedia targets. A target is a candidate only when its article's Wikidata item has a taxon name (P225): a person,
 * a concept or a list page is not a plant and is returned as a skip with its reason, never dropped silently (P-10).
 */
export function mergeTargets(
  pages: readonly ReadPage[],
  articleIds: ReadonlyMap<string, string>,
  items: ReadonlyMap<string, ItemFacts>,
  merged: Merged,
): CollectSkip[] {
  const skipped: CollectSkip[] = [];
  for (const page of pages) {
    const listing = listingOfPage(page);
    const source = `${page.lang}:${page.title}`;
    for (const title of page.targets) {
      if (isListPageTitle(title)) {
        skipped.push({ name: title, reason: "list-page", source });
        continue;
      }
      const id = articleIds.get(pageKey(page.lang, title));
      const facts = id ? items.get(id) : undefined;
      if (!facts?.taxonName) {
        skipped.push({ name: title, reason: "not-a-taxon", source });
        continue;
      }
      const seed = { name: facts.taxonName, wikidataId: facts.id };
      addRef(merged, facts.id, seed, wikidataRef(facts));
      addRef(merged, facts.id, seed, articleRef(page, title));
      addListing(merged, facts.id, seed, listing);
    }
  }
  return skipped;
}

/** The scope rule: a candidate is kept when a houseplant source lists it; the rest is skipped with its sources (P-10). */
export function applyScope(merged: Merged, skipped: CollectSkip[]): Candidate[] {
  const kept: Candidate[] = [];
  for (const entry of merged.values()) {
    if (isHouseplantListed(entry.listedBy)) {
      kept.push(entry);
      continue;
    }
    const source = entry.listedBy.map((l) => `${l.wiki}:${l.title}`).join(", ");
    skipped.push({ name: entry.name, reason: "ornamental-only", source });
  }
  return kept;
}
