// US-VAR-01/02 and US-BES-12: the cultivars that a Wikipedia article names. A quoted name is taken only on a line with a
// variegation marker that names no other species of the run; a cultivar category title is read as its article, which must
// be variegated. Each article is read once, and each skip keeps its reason (P-10). Fixture articles; no network.
import { describe, expect, it } from "vitest";
import type { Candidate, SourceRef } from "../collect/collect.ts";
import type { ReadPage } from "../collect/lists.ts";
import { WIKIPEDIA_LICENSE } from "../collect/wikipedia.ts";
import { FAKE_RETRIEVED_AT, routedFeed } from "../source/fake-feed.ts";
import { resolveArticleCultivars } from "./article-cultivars.ts";
import { markedQuotes } from "./article-quotes.ts";
import type { Matched } from "./match.ts";

const matchedOf = (canonical: string, key: number, refs: readonly SourceRef[] = []): Matched => {
  const [genus = "", epithet = ""] = canonical.split(" ");
  const candidate: Candidate = { name: canonical, wikidataId: null, refs, listedBy: [] };
  return {
    candidate,
    parts: { genus, epithet, cultivar: null },
    gbif: {
      key,
      canonicalName: canonical,
      rank: "SPECIES",
      kingdom: "Plantae",
      family: "Araceae",
      status: "ACCEPTED",
      matchType: "EXACT",
      confidence: 99,
      acceptedKey: null,
    },
    sources: [],
  };
};

const wikipediaRef = (title: string, lang: "de" | "en" = "en"): SourceRef => ({
  feed: "wikipedia",
  title,
  url: `https://${lang}.wikipedia.org/wiki/${title.replaceAll(" ", "_")}`,
  license: WIKIPEDIA_LICENSE,
  retrievedAt: FAKE_RETRIEVED_AT,
});

const categoryPage = (targets: readonly string[]): ReadPage => ({
  role: "ornamental",
  kind: "category",
  lang: "en",
  title: "Category:Ornamental plant cultivars",
  url: "https://en.wikipedia.org/wiki/Category:Ornamental_plant_cultivars",
  retrievedAt: FAKE_RETRIEVED_AT,
  targets,
});

/** The English species article: a variegated line per cultivar, a line that names another species, and a quote without a name. */
const MONSTERA = [
  "'''Monstera deliciosa''' is a climbing plant of the family Araceae.",
  "== Cultivars ==",
  "* ''Monstera deliciosa'' 'Albo Variegata', a variegated cultivar with white patches.",
  "* ''Monstera deliciosa'' 'Thai Constellation', a green cultivar.",
  "* ''Monstera deliciosa'' 'Aurea Variegata' and ''Monstera adansonii'' 'Variegata' are variegated.",
  "* ''Monstera deliciosa'' 'mint' is a variegated form.",
].join("\n");

/** The articles of the fixture world by `lang:title`; a title it lacks is a missing article (MediaWiki's missingtitle). */
const ARTICLES: Readonly<Record<string, string>> = {
  "en:Monstera deliciosa": MONSTERA,
  "de:Monstera deliciosa": "* 'Albo Variegata' ist buntblättrig.",
  "en:Monstera deliciosa 'Albo Variegata'":
    "'Albo Variegata' is a variegated cultivar of Monstera deliciosa.",
  "en:Monstera deliciosa 'Thai Constellation'":
    "'Thai Constellation' is a green cultivar of Monstera deliciosa.",
};

function wikipedia(url: URL): unknown {
  const lang = url.hostname.split(".")[0] ?? "";
  const text = ARTICLES[`${lang}:${url.searchParams.get("page") ?? ""}`];
  return text === undefined ? { error: { code: "missingtitle" } } : { parse: { wikitext: text } };
}

const SPECIES_KEY = 2868241;

describe("US-VAR-01 cultivars named by the article of a matched species", () => {
  it("takes a quoted name on a variegated line, linked to its species and citing its article (US-VAR-01)", async () => {
    const species = matchedOf("Monstera deliciosa", SPECIES_KEY, [
      wikipediaRef("Monstera deliciosa"),
    ]);
    const run = await resolveArticleCultivars(routedFeed(wikipedia), [species], []);
    expect(run.cultivars).toEqual([
      expect.objectContaining({
        name: "Monstera deliciosa 'Albo Variegata'",
        parts: expect.objectContaining({ cultivar: "Albo Variegata" }),
        speciesKey: SPECIES_KEY,
        wikidataId: null,
        marker: "Albo",
        sources: [
          {
            value: "Monstera deliciosa 'Albo Variegata'",
            feed: "wikipedia",
            url: "https://en.wikipedia.org/wiki/Monstera_deliciosa",
            license: "CC-BY-SA-4.0",
            retrievedAt: FAKE_RETRIEVED_AT,
          },
        ],
      }),
    ]);
  });

  it("reads the German article of a matched species and cites the German page (US-VAR-01)", async () => {
    const species = matchedOf("Monstera deliciosa", SPECIES_KEY, [
      wikipediaRef("Monstera deliciosa", "de"),
    ]);
    const run = await resolveArticleCultivars(routedFeed(wikipedia), [species], []);
    expect(run.cultivars).toEqual([
      expect.objectContaining({
        name: "Monstera deliciosa 'Albo Variegata'",
        sources: [
          expect.objectContaining({ url: "https://de.wikipedia.org/wiki/Monstera_deliciosa" }),
        ],
      }),
    ]);
  });

  it("reads an article once per run, however many references name it (US-VAR-01)", async () => {
    const feed = routedFeed(wikipedia);
    const species = matchedOf("Monstera deliciosa", SPECIES_KEY, [
      wikipediaRef("Monstera deliciosa"),
      wikipediaRef("Monstera deliciosa"),
    ]);
    const run = await resolveArticleCultivars(feed, [species], []);
    const asked = feed.requested.filter(
      (url) => new URL(url).searchParams.get("page") === "Monstera deliciosa",
    );
    expect(asked).toHaveLength(1);
    expect(run.cultivars).toHaveLength(1);
  });

  it("takes the quotes of a marked line only, not the doubled quotes of italics (US-VAR-01)", () => {
    const text = [
      "''Monstera deliciosa'' is variegated only in italics: ''Albo''.",
      "* 'Albo Variegata' is variegated.",
      "* 'Albo Variegata' is variegated, unlike ''Monstera adansonii''.",
      "* 'Thai Constellation' is green.",
    ].join("\n");
    expect(markedQuotes(text, "Monstera deliciosa", new Set(["Monstera"]))).toEqual([
      { quote: "Albo Variegata", marker: "Albo", otherSpecies: false },
      { quote: "Albo Variegata", marker: "Albo", otherSpecies: true },
    ]);
  });
});

describe("US-VAR-02 skips that keep their reason", () => {
  it("keeps each quoted name that is no cultivar, that another species names, or whose article is missing (US-VAR-02, P-10)", async () => {
    const species = matchedOf("Monstera deliciosa", SPECIES_KEY, [
      wikipediaRef("Monstera deliciosa"),
      wikipediaRef("Missing article"),
    ]);
    const run = await resolveArticleCultivars(routedFeed(wikipedia), [species], []);
    expect(run.skipped).toEqual([
      {
        name: "Aurea Variegata",
        reason: "other-species-named",
        wikidataId: "en:Monstera deliciosa",
      },
      { name: "Variegata", reason: "other-species-named", wikidataId: "en:Monstera deliciosa" },
      { name: "mint", reason: "not-cultivar-name", wikidataId: "en:Monstera deliciosa" },
      { name: "Missing article", reason: "not-documented", wikidataId: "en:Missing article" },
    ]);
    expect(run.examined).toBe(1);
  });
});

describe("US-BES-12 the cultivar category pages", () => {
  it("takes a cultivar title of a matched species only when its article is variegated, and keeps every other title with its reason (US-BES-12, US-VAR-02)", async () => {
    const targets = [
      "Monstera deliciosa 'Albo Variegata'",
      "Monstera deliciosa 'Thai Constellation'",
      "Monstera deliciosa 'Mint Variegata'",
      "Ficus lyrata 'Bambino'",
      "Monstera deliciosa",
    ];
    const run = await resolveArticleCultivars(
      routedFeed(wikipedia),
      [matchedOf("Monstera deliciosa", SPECIES_KEY)],
      [categoryPage(targets)],
    );
    expect(run.cultivars).toEqual([
      expect.objectContaining({
        name: "Monstera deliciosa 'Albo Variegata'",
        speciesKey: SPECIES_KEY,
        marker: "Albo",
        sources: [
          expect.objectContaining({
            url: "https://en.wikipedia.org/wiki/Monstera_deliciosa_'Albo_Variegata'",
          }),
        ],
      }),
    ]);
    expect(run.skipped).toEqual([
      {
        name: "Monstera deliciosa 'Thai Constellation'",
        reason: "not-variegated",
        wikidataId: "en:Monstera deliciosa 'Thai Constellation'",
      },
      {
        name: "Monstera deliciosa 'Mint Variegata'",
        reason: "not-documented",
        wikidataId: "en:Monstera deliciosa 'Mint Variegata'",
      },
      {
        name: "Ficus lyrata 'Bambino'",
        reason: "species-not-matched",
        wikidataId: "en:Ficus lyrata 'Bambino'",
      },
      {
        name: "Monstera deliciosa",
        reason: "not-cultivar-name",
        wikidataId: "en:Monstera deliciosa",
      },
    ]);
    expect(run.examined).toBe(2);
  });
});
