// The per-source counts of the report (US-POK-02, US-BES-12, US-VAR-01): each helper is checked against a small fixture of
// rows whose sources are known, so a count that drifts shows here before it reaches the report.
import { describe, expect, it } from "vitest";
import type { Listing } from "../collect/listing.ts";
import type { Cited } from "../resolve/names.ts";
import type { CultivarOut, SpeciesRow } from "../rows/row-types.ts";
import type { Matched } from "../resolve/match.ts";
import {
  countBy,
  familyBySource,
  namesByKey,
  speciesByListing,
  weakLinks,
} from "./report-counts.ts";

const RETRIEVED = "2026-12-18T10:00:00.000Z";

const cited = (feed: Cited["feed"]): Cited => ({
  value: "Araceae",
  feed,
  url: "https://www.wikidata.org/wiki/Q7004",
  license: "CC0-1.0",
  retrievedAt: RETRIEVED,
});

const listing = (
  title: string,
  kind: Listing["kind"] = "list",
  role: Listing["role"] = "houseplant",
): Listing => ({
  role,
  kind,
  wiki: kind === "wikidata" ? "wikidata" : "en",
  title,
  url: `https://en.wikipedia.org/wiki/${title}`,
  retrievedAt: RETRIEVED,
});

const species = (over: Partial<SpeciesRow>): SpeciesRow => ({
  nameKey: "monstera deliciosa",
  gbifKey: 1,
  name: "Monstera deliciosa",
  family: "Araceae",
  familyDe: null,
  de: null,
  en: null,
  sources: [],
  synonyms: [],
  listedBy: [],
  ...over,
});

const cultivar = (over: Partial<CultivarOut>): CultivarOut => ({
  nameKey: "monstera deliciosa albo",
  name: "Monstera deliciosa 'Albo'",
  speciesKey: 1,
  wikidataId: null,
  de: null,
  en: null,
  sources: [],
  marker: "Albo",
  link: "cultivar-page",
  listedBy: [],
  ...over,
});

describe("the counts of the generation report (US-POK-02, US-BES-12, US-VAR-01)", () => {
  it("counts the German family names by the feed that cites them (US-POK-02, P-08)", () => {
    const rows = [
      species({ familyDe: cited("wikidata") }),
      species({ familyDe: cited("wikipedia") }),
      species({ familyDe: null }),
      species({ familyDe: cited("wikidata") }),
    ];
    expect(familyBySource(rows)).toEqual({ wikidata: 2, wikipedia: 1, none: 1 });
  });

  it("counts each species once per collect listing, by role, wiki, kind and title (US-BES-12)", () => {
    const rows = [
      species({
        listedBy: [listing("Houseplant"), listing("Q3", "wikidata"), listing("Houseplant")],
      }),
      species({ listedBy: [listing("Houseplant")] }),
      species({ listedBy: [listing("Plants", "category", "ornamental")] }),
    ];
    expect(speciesByListing(rows)).toEqual({
      "houseplant en list: Houseplant": 2,
      "houseplant wikidata wikidata: Q3": 1,
      "ornamental en category: Plants": 1,
    });
  });

  it("lists only the cultivars tied by a species-article line, for review (US-VAR-01)", () => {
    const article = "https://en.wikipedia.org/wiki/Weigela";
    const names = new Map([[5, "Weigela florida"]]);
    const cultivars = [
      cultivar({
        name: "Weigela 'Purpurea'",
        speciesKey: 5,
        link: "species-article",
        sources: [
          {
            value: "Purpurea",
            feed: "wikipedia",
            url: article,
            license: "CC-BY-SA-4.0",
            retrievedAt: RETRIEVED,
          },
        ],
      }),
      cultivar({ name: "Weigela 'Bristol Ruby'", speciesKey: 5, link: "wikidata" }),
      cultivar({ name: "Weigela 'Nana'", speciesKey: 5, link: "cultivar-page" }),
      cultivar({ name: "Orphan 'X'", speciesKey: 9, link: "species-article" }),
    ];
    expect(weakLinks(cultivars, names)).toEqual([
      { name: "Weigela 'Purpurea'", species: "Weigela florida", article },
      { name: "Orphan 'X'", species: "9", article: null },
    ]);
  });

  it("names each matched species by its GBIF key, also one folded into the start list (US-POK-02)", () => {
    const matched = [{ gbif: { key: 7, canonicalName: "Sparrmannia africana" } }] as Matched[];
    expect(namesByKey(matched)).toEqual(new Map([[7, "Sparrmannia africana"]]));
  });

  it("groups items by the key they are counted under (US-POK-02)", () => {
    expect(countBy(["a", "bb", "cc"], (s) => String(s.length))).toEqual({ "1": 1, "2": 2 });
  });
});
