// Stage 1, collect (TE-12, #2967, US-BES-12): candidates from Wikidata (has-use houseplant), from Wikipedia list pages and from
// the member articles of Wikipedia categories (de, en). A candidate keeps the name its source gives, one reference per
// source and every listing (list, category or Wikidata item). A Wikipedia target is a candidate only with a taxon name (P225);
// a person, a concept or a list page is skipped with its reason. Scope: a candidate listed only by an ornamental-plant
// source is skipped with its sources (P-10). Nothing else is checked here (match does that); the merge lives in merge.ts.
import type { FeedClient } from "../source/client.ts";
import { CULTIVAR_CATEGORY_PAGES, readCategoryPages } from "./categories.ts";
import { readListPages } from "./lists.ts";
import type { ReadPage, Role } from "./lists.ts";
import { listingOfHouseplant } from "./listing.ts";
import type { Listing } from "./listing.ts";
import { applyScope, articleIdsOf, mergeItems, mergeTargets } from "./merge.ts";
import type { Merged } from "./merge.ts";
import { houseplantItemIds, itemFacts, lookupItem } from "./wikidata.ts";
import type { ItemFacts, ItemRef } from "./wikidata.ts";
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
  /** Every collect source that lists the candidate; at least one is a houseplant source (the scope rule). */
  readonly listedBy: readonly Listing[];
}

export interface ListPage {
  readonly lang: WikiLang;
  readonly title: string;
  readonly url: string;
  readonly retrievedAt: string;
  readonly links: number;
  readonly role: Role;
  readonly kind: "list" | "category";
}

export interface CollectSkip {
  readonly name: string;
  readonly reason: "no-latin-name" | "ornamental-only" | "not-a-taxon" | "list-page";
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

const listSummary = (page: ReadPage): ListPage => ({
  lang: page.lang,
  title: page.title,
  url: page.url,
  retrievedAt: page.retrievedAt,
  links: page.targets.length,
  role: page.role,
  kind: page.kind,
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
  const skipped = mergeItems(houseplantIds, items, merged, listingOfHouseplant(houseplant));
  skipped.push(...mergeTargets(pages, articleIds, items, merged));

  const candidates = applyScope(merged, skipped);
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

/** The log line of stage 1: every skip reason is counted, none is hidden (P-10). */
export function collectSummary(collected: Collected): string {
  const count = (reason: CollectSkip["reason"]) =>
    collected.skipped.filter((s) => s.reason === reason).length;
  return (
    `collect: ${collected.candidates.length} candidates, ${count("no-latin-name")} without a Latin name, ` +
    `${count("not-a-taxon")} not a taxon, ${count("list-page")} list pages, ` +
    `${count("ornamental-only")} listed only by an ornamental-plant source (not kept)`
  );
}
