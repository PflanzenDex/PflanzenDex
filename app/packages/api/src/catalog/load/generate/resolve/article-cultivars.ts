// Stage 3c, article cultivars (TE-12, #2967, US-VAR-01/02): a cultivar that a Wikipedia article names. The articles of the
// matched species (their cultivar sections and lists) and the articles of the cultivar category are read as wikitext, once
// each. A quoted name is taken only on a line with a variegation marker that names no other species of this run; it is
// linked to its species by the GBIF key and cites its article (CC BY-SA 4.0). Nothing is added that no article names (P-08).
import { normalize } from "@pflanzendex/core";
import type { SourceRef } from "../collect/collect.ts";
import type { ReadPage } from "../collect/lists.ts";
import { WIKIPEDIA_LICENSE, articleWikitext } from "../collect/wikipedia.ts";
import type { WikiLang } from "../collect/wikipedia.ts";
import { readName, speciesText } from "../identity.ts";
import type { FeedClient } from "../source/client.ts";
import { isCultivarName, markedQuotes } from "./article-quotes.ts";
import { VARIEGATION_MARKER } from "./cultivars.ts";
import type {
  CultivarLink,
  CultivarRow,
  CultivarRun,
  CultivarSkip,
  CultivarSkipReason,
} from "./cultivars.ts";
import type { Matched } from "./match.ts";

const WIKIPEDIA = "wikipedia";

interface ArticleRead {
  readonly text: string;
  readonly url: string;
  readonly retrievedAt: string;
}

interface Accumulator {
  readonly cultivars: CultivarRow[];
  readonly skipped: CultivarSkip[];
}

/** Where a cultivar name was read: its variegation marker, the article and how the name ties to its species. */
interface Via {
  readonly marker: string;
  readonly article: ArticleRead;
  readonly link: CultivarLink;
}

/** The cultivar row of a name under a matched species, or the reason it is not one; the source is the article. */
function cultivarRow(name: string, species: Matched, via: Via): CultivarRow | CultivarSkipReason {
  const { marker, article, link } = via;
  const reading = readName(name);
  if (reading.kind !== "name" || !reading.parts.cultivar) return "not-cultivar-name";
  return {
    name: reading.display,
    parts: reading.parts,
    link,
    speciesKey: species.gbif.key,
    wikidataId: null,
    de: null,
    en: null,
    sources: [
      {
        value: reading.display,
        feed: "wikipedia",
        url: article.url,
        license: WIKIPEDIA_LICENSE,
        retrievedAt: article.retrievedAt,
      },
    ],
    marker,
  };
}

const keep = (
  verdict: CultivarRow | CultivarSkipReason,
  name: string,
  id: string,
  run: Accumulator,
): void => {
  if (typeof verdict === "string") run.skipped.push({ name, reason: verdict, wikidataId: id });
  else run.cultivars.push(verdict);
};

/** The language of a Wikipedia reference of this run: only the English and the German articles are read. */
const langOf = (ref: SourceRef): WikiLang => (ref.url.startsWith("https://de.") ? "de" : "en");

/** Reads each article once per run: a species article named twice is one request. */
function articleReader(client: FeedClient) {
  const seen = new Map<string, Promise<ArticleRead | null>>();
  return (lang: WikiLang, title: string): Promise<ArticleRead | null> => {
    const key = `${lang}:${title}`;
    const known = seen.get(key) ?? articleWikitext(client, lang, title);
    seen.set(key, known);
    return known;
  };
}

/** The quoted cultivars of each matched species' own articles (the article the candidate cites). */
async function fromSpeciesArticles(
  read: ReturnType<typeof articleReader>,
  matched: readonly Matched[],
  run: Accumulator,
): Promise<number> {
  const genera = new Set(matched.map((m) => m.parts.genus));
  const seen = new Set<string>();
  let examined = 0;
  for (const m of matched) {
    const species = `${m.parts.genus} ${m.parts.epithet}`;
    for (const ref of m.candidate.refs.filter((r) => r.feed === WIKIPEDIA)) {
      const id = `${langOf(ref)}:${ref.title}`;
      // A reference named twice for one species is taken once: its quotes are not kept twice.
      if (seen.has(`${species}|${id}`)) continue;
      seen.add(`${species}|${id}`);
      const article = await read(langOf(ref), ref.title);
      if (article === null) {
        run.skipped.push({ name: ref.title, reason: "not-documented", wikidataId: id });
        continue;
      }
      examined++;
      for (const quote of markedQuotes(article.text, species, genera)) {
        const name = `${species} '${quote.quote}'`;
        const verdict = quote.otherSpecies
          ? "other-species-named"
          : isCultivarName(quote.quote)
            ? cultivarRow(name, m, { marker: quote.marker, article, link: "species-article" })
            : "not-cultivar-name";
        keep(verdict, quote.quote, id, run);
      }
    }
  }
  return examined;
}

/** The members of the cultivar category: each title names a cultivar, its species must be matched and its article variegated. */
async function fromCultivarPages(
  read: ReturnType<typeof articleReader>,
  matched: readonly Matched[],
  pages: readonly ReadPage[],
  run: Accumulator,
): Promise<number> {
  const speciesByKey = new Map(matched.map((m) => [normalize(speciesText(m.parts)), m] as const));
  let examined = 0;
  for (const page of pages) {
    for (const title of page.targets) {
      const id = `${page.lang}:${title}`;
      const reading = readName(title);
      if (reading.kind !== "name" || !reading.parts.cultivar) {
        run.skipped.push({ name: title, reason: "not-cultivar-name", wikidataId: id });
        continue;
      }
      const species = speciesByKey.get(normalize(speciesText(reading.parts)));
      if (!species) {
        run.skipped.push({ name: title, reason: "species-not-matched", wikidataId: id });
        continue;
      }
      const article = await read(page.lang, title);
      if (article === null) {
        run.skipped.push({ name: title, reason: "not-documented", wikidataId: id });
        continue;
      }
      examined++;
      const marker = VARIEGATION_MARKER.exec(article.text)?.[0];
      const verdict =
        marker === undefined
          ? "not-variegated"
          : cultivarRow(title, species, { marker, article, link: "cultivar-page" });
      keep(verdict, title, id, run);
    }
  }
  return examined;
}

/** Runs stage 3c over the matched species and the cultivar category pages; each article is read once. */
export async function resolveArticleCultivars(
  client: FeedClient,
  matched: readonly Matched[],
  cultivarPages: readonly ReadPage[],
): Promise<CultivarRun> {
  const read = articleReader(client);
  const run: Accumulator = { cultivars: [], skipped: [] };
  // The cultivar pages first: when a name is both on a page and in a species article, the stronger link is the one kept.
  const fromCategory = await fromCultivarPages(read, matched, cultivarPages, run);
  const fromSpecies = await fromSpeciesArticles(read, matched, run);
  return { cultivars: run.cultivars, skipped: run.skipped, examined: fromSpecies + fromCategory };
}
