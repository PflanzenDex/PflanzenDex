// Wikipedia reads of the generator (TE-12, #2967): list titles found by search, the link targets of list items on a
// page (wikitext) and the Wikidata item of each article (pageprops). Article text is CC BY-SA 4.0; every link keeps
// its page URL and the retrieval time.
import type { FeedClient } from "../source/client.ts";

export type WikiLang = "de" | "en";
export const WIKIPEDIA_LICENSE = "CC-BY-SA-4.0";
const BATCH_SIZE = 50;

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Rec) : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

export const articleUrl = (lang: WikiLang, title: string): string =>
  `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;

const apiUrl = (lang: WikiLang, params: Record<string, string>): string =>
  `https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;

/** Article titles of a search, in the order the search gives them. */
export async function searchTitles(
  client: FeedClient,
  lang: WikiLang,
  term: string,
): Promise<string[]> {
  const { data } = await client.getJson(
    "wikipedia",
    apiUrl(lang, {
      action: "query",
      list: "search",
      srsearch: term,
      srnamespace: "0",
      srlimit: "50",
    }),
  );
  return list(rec(rec(data).query).search)
    .map((hit) => str(rec(hit).title))
    .filter((t): t is string => t !== undefined);
}

/** Articles per category answer (the API maximum for a bot-free reader) and the answers one category may take. */
const CATEGORY_LIMIT = "500";
const MAX_CATEGORY_ANSWERS = 3;

/**
 * The members of a category with the time of the first answer: its article members (namespace 0, pages only), or with
 * `kind` "subcat" its direct subcategories. A category with more members than the answers allow stops the run: a part of
 * it is never taken as the whole (P-10).
 */
export async function categoryMembers(
  client: FeedClient,
  lang: WikiLang,
  category: string,
  kind: "page" | "subcat" = "page",
): Promise<{ targets: string[]; url: string; retrievedAt: string }> {
  const targets = new Set<string>();
  let cont: Record<string, string> = {};
  let retrievedAt = "";
  for (let answer = 1; ; answer++) {
    const { data, retrievedAt: at } = await client.getJson(
      "wikipedia",
      apiUrl(lang, {
        action: "query",
        list: "categorymembers",
        cmtitle: category,
        cmnamespace: kind === "subcat" ? "14" : "0",
        cmtype: kind,
        cmlimit: CATEGORY_LIMIT,
        ...cont,
      }),
    );
    if (answer === 1) retrievedAt = at;
    for (const member of list(rec(rec(data).query).categorymembers)) {
      const title = str(rec(member).title);
      if (title) targets.add(title);
    }
    const next = str(rec(rec(data).continue).cmcontinue);
    if (next === undefined) break;
    if (answer === MAX_CATEGORY_ANSWERS) {
      throw new Error(
        `Wikipedia category "${category}" (${lang}) has more members than the reader takes`,
      );
    }
    cont = { cmcontinue: next };
  }
  return { targets: [...targets], url: articleUrl(lang, category), retrievedAt };
}

const LINK_TARGET = /\[\[([^\]|#]+)/u;
const LIST_LINE = /^[*#|]/u;
const TABLE_MARKUP = /^\|[-+}]/u;

/**
 * The link target of the first link in each list item or table row of a page. Lines without a link, file and
 * category links (a colon in the target) and table markup are skipped; a target is returned once, in page order.
 */
export function extractListLinks(wikitext: string): string[] {
  const targets: string[] = [];
  for (const line of wikitext.split("\n")) {
    if (!LIST_LINE.test(line) || TABLE_MARKUP.test(line)) continue;
    const target = LINK_TARGET.exec(line)?.[1]?.trim().replaceAll("_", " ");
    if (!target || target.includes(":") || targets.includes(target)) continue;
    targets.push(target);
  }
  return targets;
}

/** The wikitext of a page with its address and the time of the answer; null when the page does not exist. */
export async function articleWikitext(
  client: FeedClient,
  lang: WikiLang,
  page: string,
): Promise<{ text: string; url: string; retrievedAt: string } | null> {
  const { data, retrievedAt } = await client.getJson(
    "wikipedia",
    apiUrl(lang, { action: "parse", page, prop: "wikitext" }),
  );
  const text = str(rec(rec(data).parse).wikitext);
  return text === undefined ? null : { text, url: articleUrl(lang, page), retrievedAt };
}

/** The link targets of a page's list items; the page itself is named so the report can cite it. */
export async function listLinks(
  client: FeedClient,
  lang: WikiLang,
  page: string,
): Promise<{ targets: string[]; url: string; retrievedAt: string }> {
  const read = await articleWikitext(client, lang, page);
  if (read === null) throw new Error(`Wikipedia page "${page}" (${lang}) has no wikitext`);
  return { targets: extractListLinks(read.text), url: read.url, retrievedAt: read.retrievedAt };
}

/** Wikidata item of each article title (pageprops, batches of 50); a title without an item is absent. */
export async function articleItemIds(
  client: FeedClient,
  lang: WikiLang,
  titles: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(titles)];
  for (let i = 0; i < unique.length; i += BATCH_SIZE) {
    const batch = unique.slice(i, i + BATCH_SIZE);
    const { data } = await client.getJson(
      "wikipedia",
      apiUrl(lang, {
        action: "query",
        prop: "pageprops",
        ppprop: "wikibase_item",
        titles: batch.join("|"),
      }),
    );
    const requested = new Map<string, string>();
    for (const n of list(rec(rec(data).query).normalized).map(rec)) {
      const from = str(n.from);
      const to = str(n.to);
      if (from && to) requested.set(to, from);
    }
    for (const page of list(rec(rec(data).query).pages).map(rec)) {
      const title = str(page.title);
      const item = str(rec(page.pageprops).wikibase_item);
      if (title && item) out.set(requested.get(title) ?? title, item);
    }
  }
  return out;
}
