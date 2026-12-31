import { describe, expect, it } from "vitest";
import type { CaughtSpecies } from "../types";
import {
  collectorCards,
  shortGermanName,
  type SpeciesFacts,
  type TaxonCardRow,
} from "./collector-cards";

const row = (latinName: string, extra: Partial<TaxonCardRow> = {}): TaxonCardRow => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  family: "Moraceae",
  order: "Rosales",
  summary: "Ein Baum.",
  summaryLanguage: "de",
  imageUrl: "https://upload.example/ficus.jpg",
  pageUrl: "https://de.wikipedia.org/wiki/Ficus",
  genusSpeciesCount: 800,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null },
  ...extra,
});
const facts = (latinName: string, extra: Partial<SpeciesFacts> = {}): SpeciesFacts => ({
  speciesId: `id-${latinName}`,
  latinName,
  germanName: "Birkenfeige (Zimmerlinde)",
  difficulty: 1,
  lightZone: 3,
  ...extra,
});
const caught = (species: string, extra: Partial<CaughtSpecies> = {}): CaughtSpecies => ({
  species,
  speciesId: "s1",
  source: null,
  genus: species.split(" ")[0] ?? species,
  chips: [],
  specimenCount: 1,
  caughtDate: { date: "2026-03-05", source: "caught_at" },
  germanName: null,
  familyLatin: null,
  familyGerman: null,
  genusSpeciesCount: null,
  difficulty: null,
  ...extra,
});

describe("US-POK-03 the card carries the credit of its stored picture", () => {
  const credit = {
    fileUrl: "https://commons.wikimedia.org/wiki/File:Ficus.jpg",
    license: "CC-BY-SA-4.0",
    author: "Anna Beispiel",
  } as const;

  it("US-POK-03 passes source, license and author of the picture to the card", () => {
    const [card] = collectorCards([row("Ficus benjamina", { imageCredit: credit })], [], []);
    expect(card?.imageCredit).toEqual(credit);
  });

  it("US-POK-03 P-08 a picture without a known license has no credit; the card never makes one up", () => {
    const [plain, nullCredit] = collectorCards(
      [row("Ficus benjamina"), row("Ficus lyrata", { imageCredit: null })],
      [],
      [],
    );
    expect(plain?.imageCredit).toBeNull();
    expect(nullCredit?.imageCredit).toBeNull();
  });
});

describe("US-POK-01 collector cards", () => {
  it("US-POK-01 numbers the cards consecutively in tree order (order, family, genus, species)", () => {
    const cards = collectorCards(
      [
        row("Zamia furfuracea", { order: "Cycadales", family: "Zamiaceae" }),
        row("Ficus lyrata"),
        row("Ficus benjamina"),
        row("Aloe vera", { order: "Asparagales", family: "Asphodelaceae" }),
      ],
      [],
      [],
    );
    expect(cards.map((c) => [c.number, c.species])).toEqual([
      [1, "Aloe vera"],
      [2, "Zamia furfuracea"],
      [3, "Ficus benjamina"],
      [4, "Ficus lyrata"],
    ]);
  });

  it("US-POK-01 a species without order sorts after the known ones (P-08)", () => {
    const cards = collectorCards(
      [row("Ficus lyrata", { order: null, family: null }), row("Aloe vera", { order: "Z" })],
      [],
      [],
    );
    expect(cards.map((c) => c.species)).toEqual(["Aloe vera", "Ficus lyrata"]);
  });

  it("US-POK-01 a caught species is derived from the ownership, never stored", () => {
    const [card] = collectorCards(
      [row("Ficus benjamina")],
      [],
      [caught("Ficus benjamina", { specimenCount: 3 })],
    );
    expect(card).toMatchObject({
      state: "caught",
      caughtDate: { date: "2026-03-05", source: "caught_at" },
      specimenCount: 3,
    });
  });

  it("US-POK-01 a species that is not caught yet is a missing card with name, text and image link", () => {
    const [card] = collectorCards([row("Ficus benjamina")], [facts("Ficus benjamina")], []);
    expect(card).toMatchObject({
      state: "missing",
      species: "Ficus benjamina",
      germanName: "Birkenfeige",
      germanNameFull: "Birkenfeige (Zimmerlinde)",
      summary: "Ein Baum.",
      imageUrl: "https://upload.example/ficus.jpg",
      caughtDate: null,
      specimenCount: 0,
    });
  });

  it("US-POK-01 a species the catalog does not know keeps its card with unknown values (P-08)", () => {
    const [card] = collectorCards([row("Ficus benjamina")], [], []);
    expect(card).toMatchObject({ germanName: null, difficulty: null, lightZone: null });
  });

  it("US-POK-01 two approved species with one Latin name: the card takes the first facts given, in either order", () => {
    const first = facts("Ficus benjamina", {
      germanName: "Birkenfeige",
      difficulty: 1,
      lightZone: 3,
    });
    const second = facts("Ficus benjamina", {
      germanName: "Zweite Art",
      difficulty: 3,
      lightZone: 4,
    });
    const tree = [row("Ficus benjamina")];
    const [forward] = collectorCards(tree, [first, second], []);
    const [backward] = collectorCards(tree, [second, first], []);
    expect(forward).toMatchObject({ germanNameFull: "Birkenfeige", difficulty: 1, lightZone: 3 });
    expect(backward).toMatchObject({ germanNameFull: "Zweite Art", difficulty: 3, lightZone: 4 });
  });

  it("US-QS-14 carries the language of the summary to the card, null when unknown", () => {
    const cards = collectorCards(
      [
        row("Ficus benjamina", { summaryLanguage: "en" }),
        row("Ficus elastica", { summaryLanguage: null }),
      ],
      [],
      [],
    );
    expect(cards.map((c) => c.summaryLanguage)).toEqual(["en", null]);
  });

  it("US-POK-01 cuts the addition in parentheses off the short German name", () => {
    expect(shortGermanName("Birkenfeige (Zimmerlinde)")).toBe("Birkenfeige");
    expect(shortGermanName("Efeutute")).toBe("Efeutute");
    expect(shortGermanName("(Zimmerlinde)")).toBe("(Zimmerlinde)");
    expect(shortGermanName(null)).toBeNull();
  });

  it("US-POK-01 unknown values stay null instead of invented ones (P-08)", () => {
    const [card] = collectorCards(
      [
        row("Ficus benjamina", {
          summary: null,
          imageUrl: null,
          pageUrl: null,
          genusSpeciesCount: null,
        }),
      ],
      [facts("Ficus benjamina", { germanName: null, difficulty: null, lightZone: null })],
      [],
    );
    expect(card).toMatchObject({
      summary: null,
      imageUrl: null,
      sourceUrl: null,
      genusSpeciesCount: null,
      speciesPoor: false,
      germanName: null,
      difficulty: null,
      lightZone: null,
    });
  });

  it("US-POK-01 flags a genus of at most 10 species (GBIF) as species-poor", () => {
    const cards = collectorCards(
      [
        row("Ficus benjamina", { genusSpeciesCount: 11 }),
        row("Lithops lesliei", { genusSpeciesCount: 10 }),
      ],
      [],
      [],
    );
    expect(cards.map((c) => c.speciesPoor)).toEqual([false, true]);
  });

  it("US-POK-01 links the source of a card that has a text or image", () => {
    const [card] = collectorCards([row("Ficus benjamina")], [], []);
    expect(card?.sourceUrl).toBe("https://de.wikipedia.org/wiki/Ficus");
  });
});

describe("US-VAR-02 the cultivar cards of a species card", () => {
  const cultivar = {
    speciesId: "c1",
    latinName: "Monstera deliciosa 'Thai Constellation'",
    germanName: null,
    specimenCount: 1,
    caughtDate: { date: "2026-05-02", source: "caught_at" },
  } as const;

  it("US-VAR-02 carries the caught cultivars on the species card, without a card number or count of their own", () => {
    const cards = collectorCards(
      [row("Monstera deliciosa"), row("Zamia furfuracea", { order: "Zamiales" })],
      [],
      [caught("Monstera deliciosa", { cultivars: [cultivar] })],
    );
    expect(cards).toHaveLength(2);
    expect(cards[0]?.cultivars).toEqual([cultivar]);
    expect(cards.map((c) => c.number)).toEqual([1, 2]);
    expect(cards[1]).not.toHaveProperty("cultivars");
  });

  it("US-VAR-02 a caught species without a cultivar has no cultivar list", () => {
    const [card] = collectorCards([row("Ficus benjamina")], [], [caught("Ficus benjamina")]);
    expect(card).not.toHaveProperty("cultivars");
  });
});

describe("US-POK-13 rarity in nature on the card", () => {
  const source = { url: "https://api.gbif.org/v1/x", retrievedAt: "2026-10-16T10:00:00.000Z" };
  const rarity = (category: "LC" | "VU" | "EW" | "DD") => ({
    iucn: { category, ...source },
    occurrences: { count: 1231, ...source },
    gbifKey: 42,
  });

  it("US-POK-13 carries the values with their sources and flags only threatened categories", () => {
    const cards = collectorCards(
      [
        row("Ficus a", { natureRarity: rarity("LC") }),
        row("Ficus b", { natureRarity: rarity("VU") }),
        row("Ficus c", { natureRarity: rarity("EW") }),
        row("Ficus d", { natureRarity: rarity("DD") }),
        row("Ficus e"),
      ],
      [],
      [],
    );
    expect(cards.map((c) => c.natureRarity.threatened)).toEqual([false, true, true, false, false]);
    expect(cards[0]?.natureRarity.iucn).toEqual({ category: "LC", ...source });
    expect(cards[0]?.natureRarity.occurrences).toEqual({ count: 1231, ...source });
    expect(cards[4]?.natureRarity).toMatchObject({ iucn: null, occurrences: null });
  });

  it("US-POK-13 carries the GBIF species key of the match, and null (no key) for a species without one (P-08)", () => {
    const cards = collectorCards(
      [row("Ficus a", { natureRarity: rarity("LC") }), row("Ficus b")],
      [],
      [],
    );
    expect(cards[0]?.natureRarity.gbifKey).toBe(42);
    expect(cards[1]?.natureRarity.gbifKey).toBeNull();
  });

  it("US-POK-13 does not change the tree order or the numbers (no sorting by rarity)", () => {
    const withRarity = collectorCards(
      [
        row("Ficus a", { natureRarity: rarity("VU") }),
        row("Ficus b", { natureRarity: rarity("LC") }),
      ],
      [],
      [],
    );
    expect(withRarity.map((c) => [c.number, c.species])).toEqual([
      [1, "Ficus a"],
      [2, "Ficus b"],
    ]);
  });
});

describe("US-POK-14 rarity in PflanzenDex on the card", () => {
  const basis = { participants: 5, owners: new Map([["Ficus benjamina", 2]]) };

  it("US-POK-14 puts owners, participants and percent on the card, unknown without a basis", () => {
    const [known] = collectorCards([row("Ficus benjamina")], [], [], basis);
    expect(known?.appRarity).toEqual({ owners: 2, participants: 5, percent: 40 });
    const [unknown] = collectorCards([row("Ficus benjamina")], [], []);
    expect(unknown?.appRarity).toBeNull();
  });

  it("US-POK-14 does not change the order or numbers (no sorting by rarity)", () => {
    const cards = collectorCards([row("Ficus b"), row("Ficus a")], [], [], {
      participants: 5,
      owners: new Map([["Ficus b", 5]]),
    });
    expect(cards.map((c) => c.species)).toEqual(["Ficus a", "Ficus b"]);
  });
});
