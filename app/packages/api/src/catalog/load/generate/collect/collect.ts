// Stage 1, collect (TE-12, #2967): candidates from Wikidata (has-use houseplant), from Wikipedia list pages and from the
// member articles of Wikipedia categories (de, en). A candidate keeps the name its source gives and one reference per
// source; nothing is checked here (match does that).
import type { FeedClient } from "../source/client.ts";
import { CULTIVAR_CATEGORY_PAGES, readCategoryPages } from "./categories.ts";
import { readListPages } from "./lists.ts";
import type { ReadPage } from "./lists.ts";
import { WIKIDATA_LICENSE, houseplantItemIds, itemFacts, lookupItem } from "./wikidata.ts";
import type { ItemFacts, ItemRef } from "./wikidata.ts";
import { WIKIPEDIA_LICENSE, articleItemIds, articleUrl } from "./wikipedia.ts";
import type { WikiLang } from "./wikipedia.ts";

export interface SourceRef {
  readonly feed: "wikidata" | "wikipedia";
  readonly title: string;
  readonly url: string;
  readonly license: string;
  readonly retrievedAt: string;
}

export interface Candidate {
  /** The name as the source gives it: the taxon name of the item, else the article title. */
  readonly name: string;
  readonly wikidataId: string | null;
  readonly refs: readonly SourceRef[];
}

export interface ListPage {
  readonly lang: WikiLang;
  readonly title: string;
  readonly url: string;
  readonly retrievedAt: string;
  readonly links: number;
}

export interface CollectSkip {
  readonly name: string;
  readonly reason: "no-latin-name";
  readonly source: string;
}

export interface Collected {
  readonly candidates: readonly Candidate[];
  readonly skipped: readonly CollectSkip[];
  readonly houseplant: ItemRef;
  readonly lists: readonly ListPage[];
  /** The cultivar category: its member titles are read for cultivars (resolve/article-cultivars.ts), never as candidates. */
  readonly cultivarPages: readonly ReadPage[];
  readonly items: ReadonlyMap<string, ItemFacts>;
}

/** The candidates by key: the Q-id, or `lang:title` for a Wikipedia target without an item. */
type Merged = Map<string, { name: string; wikidataId: string | null; refs: SourceRef[] }>;

const pageKey = (lang: WikiLang, title: string) => `${lang}:${title}`;

/** The Wikidata item of each Wikipedia target (English and German articles), keyed by `lang:title`. */
async function articleIdsOf(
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

/** The name and Q-id a candidate starts with, when its first reference arrives. */
interface Seed {
  readonly name: string;
  readonly wikidataId: string | null;
}

/** Adds one reference to a candidate; the same URL is kept once, so a source is never cited twice. */
function addRef(merged: Merged, key: string, seed: Seed, ref: SourceRef): void {
  const entry = merged.get(key) ?? { ...seed, refs: [] };
  if (!entry.refs.some((kept) => kept.url === ref.url)) entry.refs.push(ref);
  merged.set(key, entry);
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

/** The houseplant items; an item without a taxon name is skipped and reported, never dropped silently (P-10). */
function mergeItems(
  ids: readonly string[],
  items: ReadonlyMap<string, ItemFacts>,
  merged: Merged,
  skipped: CollectSkip[],
): void {
  for (const id of ids) {
    const facts = items.get(id);
    if (!facts?.taxonName) {
      skipped.push({ name: id, reason: "no-latin-name", source: "wikidata" });
      continue;
    }
    addRef(merged, id, { name: facts.taxonName, wikidataId: id }, wikidataRef(facts));
  }
}

/** The Wikipedia targets: a target whose article is an item with a taxon name joins that item, the rest keep their title. */
function mergeTargets(
  pages: readonly ReadPage[],
  articleIds: ReadonlyMap<string, string>,
  items: ReadonlyMap<string, ItemFacts>,
  merged: Merged,
): void {
  for (const page of pages) {
    for (const title of page.targets) {
      const id = articleIds.get(pageKey(page.lang, title));
      const facts = id ? items.get(id) : undefined;
      const ref = articleRef(page, title);
      if (facts?.taxonName) {
        const seed = { name: facts.taxonName, wikidataId: facts.id };
        addRef(merged, facts.id, seed, wikidataRef(facts));
        addRef(merged, facts.id, seed, ref);
      } else {
        addRef(
          merged,
          id ?? pageKey(page.lang, title),
          { name: title, wikidataId: id ?? null },
          ref,
        );
      }
    }
  }
}

const listSummary = (page: ReadPage): ListPage => ({
  lang: page.lang,
  title: page.title,
  url: page.url,
  retrievedAt: page.retrievedAt,
  links: page.targets.length,
});

/** Runs stage 1. `limit` keeps the first candidates only (a smoke run); the default keeps all. */
export async function collect(
  client: FeedClient,
  options: { readonly limit?: number | undefined } = {},
): Promise<Collected> {
  const houseplant = await lookupItem(client, "houseplant");
  const houseplantIds = await houseplantItemIds(client, houseplant.id);
  const pages = [...(await readListPages(client)), ...(await readCategoryPages(client))];
  const articleIds = await articleIdsOf(client, pages);
  const items = await itemFacts(client, [...houseplantIds, ...articleIds.values()]);

  const merged: Merged = new Map();
  const skipped: CollectSkip[] = [];
  mergeItems(houseplantIds, items, merged, skipped);
  mergeTargets(pages, articleIds, items, merged);

  const candidates = [...merged.values()];
  const cultivarPages = await readCategoryPages(client, CULTIVAR_CATEGORY_PAGES);
  return {
    candidates: options.limit === undefined ? candidates : candidates.slice(0, options.limit),
    skipped,
    houseplant,
    // The cultivar category is cited with the lists: the report names every page a cultivar came from (P-10).
    lists: [...pages, ...cultivarPages].map(listSummary),
    cultivarPages,
    items,
  };
}
