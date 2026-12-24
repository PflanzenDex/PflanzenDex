import { describe, expect, it } from "vitest";
import { browsePokedex, type CaughtSpecies } from "./index";

const card = (species: string, extra: Partial<CaughtSpecies> = {}): CaughtSpecies => ({
  species,
  speciesId: `id-${species}`,
  source: null,
  genus: species.split(" ")[0] ?? species,
  chips: [],
  specimenCount: 1,
  caughtDate: { date: "2026-01-01", source: "caught_at" },
  germanName: null,
  familyLatin: null,
  familyGerman: null,
  genusSpeciesCount: null,
  difficulty: null,
  ...extra,
});
const ficus = card("Ficus lyrata", {
  germanName: "Geigenfeige",
  familyLatin: "Moraceae",
  familyGerman: "Maulbeergewächse",
  caughtDate: { date: "2026-03-05", source: "caught_at" },
});
const elastica = card("Ficus elastica", {
  germanName: "Gummibaum",
  familyLatin: "Moraceae",
  familyGerman: "Maulbeergewächse",
  caughtDate: { date: "2026-08-01", source: "created_at" },
  genusSpeciesCount: 800,
});
const aloe = card("Aloe vera", {
  germanName: "Echte Aloe",
  familyLatin: "Asphodelaceae",
  familyGerman: null,
  caughtDate: { date: null, source: "unknown" },
  genusSpeciesCount: 9,
});
const citrus = card("Citrus limon", { germanName: "Zitrone", genusSpeciesCount: 12 });
const all = [ficus, elastica, aloe, citrus];
const names = (r: readonly CaughtSpecies[]) => r.map((c) => c.species);

describe("US-POK-08 search, filter, sort", () => {
  it("US-POK-08 search is case-insensitive over species name, German name, genus and family", () => {
    const find = (query: string) =>
      names(browsePokedex(all, { query, filter: "all", sort: "alphabetical" }).flat);
    expect(find("FICUS")).toEqual(["Ficus lyrata", "Ficus elastica"]);
    expect(find("geigen")).toEqual(["Ficus lyrata"]);
    expect(find("citr")).toEqual(["Citrus limon"]);
    expect(find("asphodel")).toEqual(["Aloe vera"]);
    expect(find("maulbeer")).toEqual(["Ficus lyrata", "Ficus elastica"]);
    expect(find("  zitrone ")).toEqual(["Citrus limon"]);
  });

  it("US-POK-08 an empty search keeps everything and a search without hit is empty", () => {
    expect(
      browsePokedex(all, { query: "", filter: "all", sort: "alphabetical" }).flat,
    ).toHaveLength(4);
    expect(browsePokedex(all, { query: "xyz", filter: "all", sort: "alphabetical" }).flat).toEqual(
      [],
    );
  });

  it("US-POK-08 filter Caught keeps every card (the page lists caught species only)", () => {
    expect(
      browsePokedex(all, { query: "", filter: "caught", sort: "alphabetical" }).flat,
    ).toHaveLength(4);
  });

  it("US-POK-08 filter Species-poor keeps genus counts up to 10 and never guesses an unknown count", () => {
    const r = browsePokedex(all, { query: "", filter: "species_poor", sort: "alphabetical" });
    expect(names(r.flat)).toEqual(["Aloe vera"]);
  });

  it("US-POK-08 · US-QS-32 sorted alphabetically by the name shown (the German name where there is one)", () => {
    expect(
      names(browsePokedex(all, { query: "", filter: "all", sort: "alphabetical" }).flat),
    ).toEqual(["Aloe vera", "Ficus lyrata", "Ficus elastica", "Citrus limon"]);
  });

  it("US-POK-08 sorted by catch date: newest first, without date after", () => {
    expect(
      names(browsePokedex(all, { query: "", filter: "all", sort: "catch_date" }).flat),
    ).toEqual(["Ficus elastica", "Ficus lyrata", "Citrus limon", "Aloe vera"]);
  });

  it("US-POK-08 sorted by species count ascending, unknown last", () => {
    expect(
      names(browsePokedex(all, { query: "", filter: "all", sort: "species_count" }).flat),
    ).toEqual(["Aloe vera", "Citrus limon", "Ficus elastica", "Ficus lyrata"]);
  });

  it("US-POK-08 grouped by family with n / m, m unknown without a tree, unknown family last", () => {
    const r = browsePokedex(all, { query: "", filter: "all", sort: "family" });
    expect(r.groups.map((g) => [g.family, g.caught, g.total, names(g.species)])).toEqual([
      ["Asphodelaceae", 1, null, ["Aloe vera"]],
      ["Moraceae", 2, null, ["Ficus lyrata", "Ficus elastica"]],
      [null, 1, null, ["Citrus limon"]],
    ]);
    expect(r.flat).toEqual([]);
  });

  it("US-POK-08 a flat sort has no groups", () => {
    expect(browsePokedex(all, { query: "", filter: "all", sort: "catch_date" }).groups).toEqual([]);
  });

  it("US-POK-08 search and filter apply inside groups", () => {
    const r = browsePokedex(all, { query: "ficus", filter: "all", sort: "family" });
    expect(r.groups.map((g) => g.family)).toEqual(["Moraceae"]);
  });
});

describe("US-QS-32 the sort follows the name shown (F-0119)", () => {
  it("US-QS-32 alphabetical order follows the German name where a species has one, else the scientific name", () => {
    // Shown: Echte Aloe, Geigenfeige, Gummibaum, Zitrone.
    expect(
      names(browsePokedex(all, { query: "", filter: "all", sort: "alphabetical" }).flat),
    ).toEqual(["Aloe vera", "Ficus lyrata", "Ficus elastica", "Citrus limon"]);
  });

  it("US-QS-32 a missing or empty German name, or one equal to the scientific name, sorts by the scientific name", () => {
    const bellis = card("Bellis perennis", { germanName: null });
    const carica = card("Ficus carica", { germanName: "Ficus carica" });
    const empty = card("Carex brizoides", { germanName: "" });
    const list = [citrus, carica, bellis, empty];
    expect(
      names(browsePokedex(list, { query: "", filter: "all", sort: "alphabetical" }).flat),
    ).toEqual(["Bellis perennis", "Carex brizoides", "Ficus carica", "Citrus limon"]);
  });

  it("US-QS-32 issue 1985 the families stand in the order of the name shown, German where known", () => {
    const cactus = card("Opuntia microdasys", {
      familyLatin: "Cactaceae",
      familyGerman: "Kakteengew\u00e4chse",
    });
    const grass = card("Zea mays", { familyLatin: "Poaceae" });
    const groups = browsePokedex([grass, ficus, cactus], {
      query: "",
      filter: "all",
      sort: "family",
    }).groups;
    // Shown: Kakteengew\u00e4chse, Maulbeergew\u00e4chse, Poaceae.
    expect(groups.map((g) => g.family)).toEqual(["Cactaceae", "Moraceae", "Poaceae"]);
    const german = card("Aloe vera", { familyLatin: "Asphodelaceae", familyGerman: "Zz" });
    expect(
      browsePokedex([german, grass], { query: "", filter: "all", sort: "family" }).groups.map(
        (g) => g.family,
      ),
    ).toEqual(["Poaceae", "Asphodelaceae"]);
  });

  it("US-QS-32 the species of a family are listed in the order of the name shown", () => {
    const moraceae = browsePokedex(all, { query: "", filter: "all", sort: "family" }).groups.find(
      (g) => g.family === "Moraceae",
    );
    expect(names(moraceae?.species ?? [])).toEqual(["Ficus lyrata", "Ficus elastica"]);
  });
});

describe("US-BES-05 the species ordered by difficulty", () => {
  it("US-BES-05 the easiest first, a tie by the shown name, an unknown difficulty last (P-08)", () => {
    const list = [
      card("Aloe vera"),
      card("Ficus lyrata", { germanName: "Geigenfeige", difficulty: 2 }),
      card("Citrus limon", { germanName: "Zitrone", difficulty: 1 }),
      card("Abutilon pictum"),
      card("Ficus elastica", { germanName: "Gummibaum", difficulty: 1 }),
    ];
    const sorted = browsePokedex(list, { query: "", filter: "all", sort: "difficulty" });
    expect(names(sorted.flat)).toEqual([
      "Ficus elastica",
      "Citrus limon",
      "Ficus lyrata",
      "Abutilon pictum",
      "Aloe vera",
    ]);
    expect(sorted.groups).toEqual([]);
  });
});
