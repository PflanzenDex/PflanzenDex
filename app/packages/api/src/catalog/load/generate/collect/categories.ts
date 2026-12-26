// Stage 1, categories (TE-12, #2967, US-BES-12): the article members of the houseplant and ornamental-plant categories of
// Wikipedia. Each title was found by a category search (2026-12-18), not guessed. A member article is a candidate like a
// list link; its Wikidata item is read by collect.ts. Only the houseplant categories keep a candidate alone (scope rule).
import type { FeedClient } from "../source/client.ts";
import type { ReadPage, Role } from "./lists.ts";
import { categoryMembers } from "./wikipedia.ts";
import type { WikiLang } from "./wikipedia.ts";

interface CategorySpec {
  readonly lang: WikiLang;
  readonly title: string;
  readonly role: Role;
  /** Also the articles of each direct subcategory (a genus category per genus). One level only, never deeper. */
  readonly subcategories?: boolean;
}

/**
 * The houseplant groups (owner decision 2026-12-18, issue 49): the plant groups that hold houseplants, in English and German
 * Wikipedia. Their genus subcategories hold the species. The groups include species that are no houseplant (a fern or an
 * orchid outdoors); the scope rule needs a houseplant source only, so the groups are the houseplant source (report).
 */
const HOUSEPLANT_GROUPS: readonly CategorySpec[] = [
  { lang: "en", title: "Category:Cacti", role: "houseplant", subcategories: true },
  { lang: "en", title: "Category:Succulent plants", role: "houseplant", subcategories: true },
  { lang: "en", title: "Category:Orchids", role: "houseplant", subcategories: true },
  { lang: "en", title: "Category:Carnivorous plants", role: "houseplant", subcategories: true },
  { lang: "en", title: "Category:Ferns", role: "houseplant", subcategories: true },
  { lang: "en", title: "Category:Bromeliaceae", role: "houseplant", subcategories: true },
  { lang: "en", title: "Category:Araceae", role: "houseplant", subcategories: true },
  { lang: "en", title: "Category:Hoya", role: "houseplant", subcategories: true },
  { lang: "en", title: "Category:Peperomia", role: "houseplant", subcategories: true },
  { lang: "en", title: "Category:Tillandsia", role: "houseplant", subcategories: true },
  { lang: "de", title: "Kategorie:Orchideen", role: "houseplant", subcategories: true },
  {
    lang: "de",
    title: "Kategorie:Fleischfressende Pflanze",
    role: "houseplant",
    subcategories: true,
  },
  { lang: "de", title: "Kategorie:Hoya", role: "houseplant", subcategories: true },
  { lang: "de", title: "Kategorie:Farne", role: "houseplant", subcategories: true },
  { lang: "de", title: "Kategorie:Aronstabgewächse", role: "houseplant", subcategories: true },
  { lang: "de", title: "Kategorie:Bromeliaceae", role: "houseplant", subcategories: true },
  { lang: "de", title: "Kategorie:Araceae", role: "houseplant", subcategories: true },
];

/**
 * The category pages: en "House plants" (255 members), "Geophytic peperomias" (5) and the houseplant groups above. The
 * ornamental-plant categories are read too (en "Ornamental plants", 102; de "Zierpflanze", 478), but a candidate listed
 * only there is dropped (collect.ts).
 */
export const CATEGORY_PAGES: readonly CategorySpec[] = [
  { lang: "en", title: "Category:House plants", role: "houseplant" },
  { lang: "en", title: "Category:Geophytic peperomias", role: "houseplant" },
  ...HOUSEPLANT_GROUPS,
  { lang: "en", title: "Category:Ornamental plants", role: "ornamental" },
  { lang: "de", title: "Kategorie:Zierpflanze", role: "ornamental" },
];

/** en "Ornamental plant cultivars" (132 members, most titled "Genus 'Cultivar'"): read for cultivars, never as candidates. */
export const CULTIVAR_CATEGORY_PAGES: readonly CategorySpec[] = [
  { lang: "en", title: "Category:Ornamental plant cultivars", role: "ornamental" },
];

/** The article members of a category; with `subcategories`, also those of each direct subcategory (one level). */
async function membersOf(
  client: FeedClient,
  spec: CategorySpec,
): Promise<{ targets: string[]; url: string; retrievedAt: string }> {
  const own = await categoryMembers(client, spec.lang, spec.title);
  if (!spec.subcategories) return own;
  const targets = new Set(own.targets);
  const subs = await categoryMembers(client, spec.lang, spec.title, "subcat");
  for (const sub of subs.targets) {
    for (const title of (await categoryMembers(client, spec.lang, sub)).targets) targets.add(title);
  }
  return { ...own, targets: [...targets] };
}

/** Reads the members of each category once; a category that cannot be read stops the run, nothing is dropped (P-10). */
export async function readCategoryPages(
  client: FeedClient,
  specs: readonly CategorySpec[] = CATEGORY_PAGES,
): Promise<ReadPage[]> {
  const pages: ReadPage[] = [];
  for (const spec of specs) {
    const read = await membersOf(client, spec);
    pages.push({
      lang: spec.lang,
      title: spec.title,
      role: spec.role,
      kind: "category",
      url: read.url,
      retrievedAt: read.retrievedAt,
      targets: read.targets,
    });
  }
  return pages;
}
