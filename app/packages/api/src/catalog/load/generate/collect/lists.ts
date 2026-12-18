// Stage 1, lists (TE-12, #2967): the houseplant list pages, named directly and found by search, read for their links.
// Each link is a target; collect.ts merges the targets with the Wikidata items. Every page has a role: only a houseplant
// page keeps a candidate alone (collect.ts, the scope rule).
import type { FeedClient } from "../source/client.ts";
import { listLinks, searchTitles } from "./wikipedia.ts";
import type { WikiLang } from "./wikipedia.ts";

/** The scope of a source: a houseplant source keeps its candidates; an ornamental-plant source alone does not. */
export type Role = "houseplant" | "ornamental";

interface ListSpec {
  readonly lang: WikiLang;
  readonly title: string;
  readonly role: Role;
}

/** A list page as read: its address, the time of the answer and the link targets. */
export interface ReadPage extends ListSpec {
  readonly kind: "list" | "category";
  readonly url: string;
  readonly retrievedAt: string;
  readonly targets: readonly string[];
}

/** Houseplant list pages named directly: the English article and the German lists of houseplants. */
const LIST_PAGES: readonly ListSpec[] = [
  { lang: "en", title: "Houseplant", role: "houseplant" },
  { lang: "de", title: "Zimmerpflanze", role: "houseplant" },
  { lang: "de", title: "Liste luftreinigender Pflanzen", role: "houseplant" },
];

interface ListSearch {
  readonly lang: WikiLang;
  readonly term: string;
}

/** Searches whose hits are kept when the title is a list of houseplants (the search finds the titles, see isListTitle). */
const LIST_SEARCHES: readonly ListSearch[] = [
  { lang: "en", term: "list of houseplants" },
  { lang: "de", term: "Liste Zimmerpflanzen" },
];

const LIST_PREFIX = /^(List of|Liste )/u;
const HOUSEPLANT_WORD = /houseplant|zimmerpflanz|luftreinigend/iu;

/** A title that names a list of houseplants: "List of ..." or "Liste ..." with a houseplant word. Domesticated-plant lists do not pass. */
const isListTitle = (title: string): boolean =>
  LIST_PREFIX.test(title) && HOUSEPLANT_WORD.test(title);

/** A title that names a list of anything ("List of ...", "Liste ..."): a list is never a candidate (US-POK-02, P-10). */
export const isListPageTitle = (title: string): boolean => LIST_PREFIX.test(title);

/** Reads the named and the found list pages, each once. */
export async function readListPages(client: FeedClient): Promise<ReadPage[]> {
  const found: ListSpec[] = [];
  for (const search of LIST_SEARCHES) {
    for (const title of await searchTitles(client, search.lang, search.term)) {
      if (isListTitle(title)) found.push({ lang: search.lang, title, role: "houseplant" });
    }
  }
  const specs = [...LIST_PAGES, ...found].filter(
    (s, i, all) => all.findIndex((o) => o.lang === s.lang && o.title === s.title) === i,
  );
  const pages: ReadPage[] = [];
  for (const spec of specs) {
    const read = await listLinks(client, spec.lang, spec.title);
    pages.push({
      ...spec,
      kind: "list",
      url: read.url,
      retrievedAt: read.retrievedAt,
      targets: read.targets,
    });
  }
  return pages;
}
