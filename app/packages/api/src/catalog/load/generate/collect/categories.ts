// Stage 1, categories (TE-12, #2967, US-BES-12): the article members of the houseplant and ornamental-plant categories of
// Wikipedia. Each title was found by a category search (2026-12-18), not guessed. A member article is a candidate like a
// list link; its Wikidata item is read by collect.ts.
import type { FeedClient } from "../source/client.ts";
import type { ReadPage } from "./lists.ts";
import { categoryMembers } from "./wikipedia.ts";
import type { WikiLang } from "./wikipedia.ts";

interface CategorySpec {
  readonly lang: WikiLang;
  readonly title: string;
}

/** en "House plants" (255 members), "Geophytic peperomias" (5), "Ornamental plants" (102); de "Zierpflanze" (478). */
export const CATEGORY_PAGES: readonly CategorySpec[] = [
  { lang: "en", title: "Category:House plants" },
  { lang: "en", title: "Category:Geophytic peperomias" },
  { lang: "en", title: "Category:Ornamental plants" },
  { lang: "de", title: "Kategorie:Zierpflanze" },
];

/** en "Ornamental plant cultivars" (132 members, most titled "Genus 'Cultivar'"): read for cultivars, never as candidates. */
export const CULTIVAR_CATEGORY_PAGES: readonly CategorySpec[] = [
  { lang: "en", title: "Category:Ornamental plant cultivars" },
];

/** Reads the members of each category once; a category that cannot be read stops the run, nothing is dropped (P-10). */
export async function readCategoryPages(
  client: FeedClient,
  specs: readonly CategorySpec[] = CATEGORY_PAGES,
): Promise<ReadPage[]> {
  const pages: ReadPage[] = [];
  for (const spec of specs) {
    const read = await categoryMembers(client, spec.lang, spec.title);
    pages.push({ ...spec, url: read.url, retrievedAt: read.retrievedAt, targets: read.targets });
  }
  return pages;
}
