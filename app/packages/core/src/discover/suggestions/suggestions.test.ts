import { describe, expect, it } from "vitest";
import type { CollectorCard, TaxonCardRow } from "../../pokedex";
import { InMemoryWishes } from "../../wishlist/test-helpers";
import { wishNameKey, type ZoneStock } from "../../wishlist";
import { DECK_SIZE, candidatesOf, deckOf, suggestions } from "./index";

const card = (species: string, extra: Partial<CollectorCard> = {}): CollectorCard => ({
  number: 1,
  species,
  state: "missing",
  germanName: null,
  germanNameFull: null,
  summary: "Ein Text.",
  summaryLanguage: "de",
  genus: species.split(" ")[0] ?? species,
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null, threatened: false },
  appRarity: null,
  speciesPoor: false,
  difficulty: 2,
  lightZone: 3,
  imageUrl: "https://upload.example/x.jpg",
  sourceUrl: "https://de.wikipedia.org/wiki/X",
  family: "Moraceae",
  order: null,
  caughtDate: null,
  specimenCount: 0,
  ...extra,
});
const row = (latinName: string, family = "Moraceae"): TaxonCardRow => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  family,
  order: "Rosales",
  summary: null,
  summaryLanguage: null,
  imageUrl: null,
  pageUrl: null,
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null },
});
const names = (list: readonly { species: string }[]) => list.map((s) => s.species);

describe("US-ENT-01 suggestions", () => {
  it("US-ENT-01 suggests only species that are not caught and not on the wishlist", () => {
    const cards = [
      card("Ficus lyrata", { state: "caught" }),
      card("Ficus elastica"),
      card("Aloe vera"),
    ];
    expect(names(candidatesOf(cards, ["Aloe  Vera"]))).toEqual(["Ficus elastica"]);
  });

  it("US-POK-03 keeps the credit of the picture on the suggestion, and none where the card has none (P-08)", () => {
    const imageCredit = {
      fileUrl: "https://commons.wikimedia.org/wiki/File:X.jpg",
      license: "CC0-1.0",
      author: null,
    } as const;
    const [credited, plain] = candidatesOf(
      [card("Aloe vera", { imageCredit }), card("Aloe ferox")],
      [],
    );
    expect(credited?.imageCredit).toEqual(imageCredit);
    expect(plain?.imageCredit).toBeNull();
  });

  it("US-QS-14 keeps the language of the summary on the suggestion", () => {
    const [english] = candidatesOf([card("Aloe vera", { summaryLanguage: "en" })], []);
    expect(english?.summaryLanguage).toBe("en");
  });

  it("US-ENT-01 gives every card 1 to 3 reasons from own data and no percentage or match", () => {
    const cards = [
      card("Ficus lyrata", { state: "caught" }),
      card("Aloe vera", { family: "Asphodelaceae" }),
    ];
    const [aloe] = candidatesOf(cards, []);
    expect(aloe?.reasons).toEqual([
      "Neue Familie: Asphodelaceae fehlt dir noch im Pokédex.",
      "Diese Art hast du noch nicht gefangen.",
    ]);
    expect(aloe?.reasons.join(" ")).not.toMatch(/%|match/i);
  });

  it("US-ENT-01 issue 1985 names a new family in German where the name is known", () => {
    const [aloe] = candidatesOf(
      [
        card("Ficus lyrata", { state: "caught" }),
        card("Aloe vera", { family: "Asphodelaceae", familyGerman: "Affodillgew\u00e4chse" }),
      ],
      [],
    );
    expect(aloe?.reasons[0]).toBe(
      "Neue Familie: Affodillgew\u00e4chse fehlt dir noch im Pok\u00e9dex.",
    );
    // The key of the family stays the Latin name.
    expect(aloe?.family).toBe("Asphodelaceae");
  });

  it("US-ENT-01 puts species of a new family first and keeps the tree order otherwise", () => {
    const cards = [
      card("Ficus lyrata", { state: "caught" }),
      card("Ficus elastica"),
      card("Aloe vera", { family: "Asphodelaceae" }),
      card("Ficus carica"),
    ];
    expect(names(candidatesOf(cards, []))).toEqual(["Aloe vera", "Ficus elastica", "Ficus carica"]);
  });

  it("US-ENT-01 shows unknown values as null and all DM-ENT-01 attributes as unknown", () => {
    const [s] = candidatesOf([card("Aloe vera", { difficulty: null, lightZone: null })], []);
    expect(s).toMatchObject({ difficulty: null, lightZone: null });
    expect(s?.attributes).toEqual({
      humidity: null,
      minTemperature: null,
      toxicToPets: null,
      growthSize: null,
      lightDescription: null,
    });
  });

  it("US-ENT-01 deals the deck in decks of the deck size and the same data gives the same deck", () => {
    const cards = Array.from({ length: DECK_SIZE + 3 }, (_, i) => card(`Ficus s${i}`));
    const all = candidatesOf(cards, []);
    expect(deckOf(all, 1).suggestions).toHaveLength(DECK_SIZE);
    expect(deckOf(all, 2).suggestions).toHaveLength(3);
    expect(deckOf(all, 1)).toEqual(deckOf(candidatesOf(cards, []), 1));
  });

  it("US-ENT-01 says why there is nothing: everything owned or decided, and what to do next", () => {
    const empty = deckOf([], 1).empty;
    expect(empty?.reason).toBe("all_decided");
    expect(empty?.text).toContain("Keine neuen Vorschläge");
    expect(empty?.nextAction).not.toBe("");
  });

  it("US-ENT-01 reads the deck of the account from catalog, ownership and wishes", async () => {
    const wishes = new InMemoryWishes();
    await wishes.create("anna", {
      name: "Aloe vera",
      nameKey: wishNameKey("Aloe vera"),
      german: null,
      targetZoneId: null,
      difficulty: null,
      reasoning: null,
      imageUrl: null,
      imageSource: null,
      license: null,
    });
    const deps = {
      ownership: {
        specimens: { list: async () => [] },
        species: { find: async () => null, findMany: async () => [] },
      },
      tree: {
        tree: async () => [row("Aloe vera", "Asphodelaceae"), row("Ficus lyrata")],
        facts: async () => [],
        appRarity: async () => ({ participants: 0, owners: new Map() }),
      },
      wishes,
    };
    const anna = await suggestions(deps, "anna", "Europe/Berlin");
    expect(names(anna.suggestions)).toEqual(["Ficus lyrata"]);
    const ben = await suggestions(deps, "ben", "Europe/Berlin");
    // One of the two explores (US-ENT-06) and moves inside the deck; both are there.
    expect(names(ben.suggestions).sort()).toEqual(["Aloe vera", "Ficus lyrata"]);
  });

  it("US-ENT-01 says the catalog is empty when the tree has no species", async () => {
    const deps = {
      ownership: {
        specimens: { list: async () => [] },
        species: { find: async () => null, findMany: async () => [] },
      },
      tree: {
        tree: async () => [],
        facts: async () => [],
        appRarity: async () => ({ participants: 0, owners: new Map() }),
      },
      wishes: new InMemoryWishes(),
    };
    expect((await suggestions(deps, "anna", "Europe/Berlin")).empty?.reason).toBe("catalog_empty");
  });
});

const stock = (...counts: number[]): ZoneStock[] =>
  counts.map((count, i) => ({ zoneId: `z${i + 2}`, name: `Lampe ${i + 2}`, count }));

describe("US-ENT-03 reasons from own data", () => {
  it("US-ENT-03 names the zone with the fewest plants as a reason, with the own count", () => {
    const [s] = candidatesOf([card("Aloe vera", { lightZone: 4 })], [], stock(3, 2, 1));
    expect(s?.reasons).toContain("Lampe 4 hat die wenigsten Pflanzen (1).");
  });

  it("US-ENT-03 says so when no plant stands in the zone yet, and names no reason when the zones are tied", () => {
    const [empty] = candidatesOf([card("Aloe vera", { lightZone: 3 })], [], stock(2, 0, 2));
    expect(empty?.reasons).toContain("In Lampe 3 steht noch keine Pflanze.");
    const [tie] = candidatesOf([card("Aloe vera", { lightZone: 3 })], [], stock(2, 2, 2));
    expect(tie?.reasons.join(" ")).not.toMatch(/wenigsten|keine Pflanze/);
    const [none] = candidatesOf([card("Aloe vera", { lightZone: 3 })], [], stock(0, 0, 0));
    expect(none?.reasons.join(" ")).not.toMatch(/wenigsten|keine Pflanze/);
  });

  it("US-ENT-03 gives no space reason for an unknown zone or a zone that is not the thinnest (P-08)", () => {
    const [unknown] = candidatesOf([card("Aloe vera", { lightZone: null })], [], stock(3, 2, 1));
    const [full] = candidatesOf([card("Aloe vera", { lightZone: 2 })], [], stock(3, 2, 1));
    const [cutting] = candidatesOf([card("Aloe vera", { lightZone: 1 })], [], stock(3, 2, 1));
    for (const s of [unknown, full, cutting]) expect(s?.reasons.join(" ")).not.toMatch(/wenigsten/);
  });

  it("US-ENT-03 shows at most 3 reasons, strongest first, none from the model and no percentage", () => {
    const cards = [
      card("Ficus lyrata", { state: "caught" }),
      card("Aloe vera", { family: "Asphodelaceae", lightZone: 4 }),
    ];
    const [s] = candidatesOf(cards, [], stock(3, 2, 1));
    expect(s?.reasons).toEqual([
      "Lampe 4 hat die wenigsten Pflanzen (1).",
      "Neue Familie: Asphodelaceae fehlt dir noch im Pokédex.",
      "Diese Art hast du noch nicht gefangen.",
    ]);
    expect(s?.reasons.length).toBeLessThanOrEqual(3);
    expect(s?.reasons.join(" ")).not.toMatch(/%|match/i);
  });

  it("US-ENT-03 orders by the shares a species has (space, new family), the tree order breaks ties (FR-ENT-02, FR-ENT-05)", () => {
    const cards = [
      card("Ficus lyrata", { state: "caught" }),
      card("Ficus elastica", { lightZone: 2 }),
      card("Ficus carica", { lightZone: 4 }),
      card("Aloe vera", { family: "Asphodelaceae", lightZone: 4 }),
      card("Aloe arborescens", { family: "Asphodelaceae", lightZone: 2 }),
    ];
    expect(names(candidatesOf(cards, [], stock(3, 2, 1)))).toEqual([
      "Aloe vera",
      "Ficus carica",
      "Aloe arborescens",
      "Ficus elastica",
    ]);
  });

  it("US-ENT-03 reads the stock of the account through the port and works without one", async () => {
    const asked: string[] = [];
    const deps = {
      ownership: {
        specimens: { list: async () => [] },
        species: { find: async () => null, findMany: async () => [] },
      },
      tree: {
        tree: async () => [row("Aloe vera", "Asphodelaceae")],
        facts: async () => [],
        appRarity: async () => ({ participants: 0, owners: new Map() }),
      },
      wishes: new InMemoryWishes(),
    };
    const bare = await suggestions(deps, "anna", "Europe/Berlin");
    expect(bare.suggestions[0]?.reasons.join(" ")).not.toMatch(/wenigsten/);
    const withStock = await suggestions(
      {
        ...deps,
        stock: {
          stock: async (userId) => {
            asked.push(userId);
            return stock(0, 0, 0);
          },
        },
      },
      "anna",
      "Europe/Berlin",
    );
    expect(asked).toEqual(["anna"]);
    expect(withStock.suggestions).toHaveLength(1);
  });
});

describe("US-ENT-07 deck filtered to a light zone", () => {
  const facts = (latinName: string, lightZone: number) => ({
    speciesId: `id-${latinName}`,
    latinName,
    germanName: null,
    difficulty: 2,
    lightZone,
  });
  const depsWith = (
    zoneOf: Record<string, number>,
    buffer?: number,
    wishes = new InMemoryWishes(),
  ): Parameters<typeof suggestions>[0] => ({
    ownership: {
      specimens: { list: async () => [] },
      species: { find: async () => null, findMany: async () => [] },
    },
    tree: {
      tree: async () => Object.keys(zoneOf).map((n) => row(n)),
      facts: async () => Object.entries(zoneOf).map(([n, z]) => facts(n, z)),
      appRarity: async () => ({ participants: 0, owners: new Map() }),
    },
    wishes,
    stock: {
      stock: async () => stock(1, 1, 1),
      ...(buffer === undefined ? {} : { buffer: async () => buffer }),
    },
  });

  it("US-ENT-07 shows only species of the chosen zone and names the zone", async () => {
    const deps = depsWith({ "Ficus a": 3, "Ficus b": 4, "Ficus c": 3, "Ficus d": 3 });
    const deck = await suggestions(deps, "anna", "Europe/Berlin", { zone: 3 });
    expect(names(deck.suggestions).sort()).toEqual(["Ficus a", "Ficus c", "Ficus d"]);
    expect(deck.zoneFilter).toMatchObject({ zone: 3, name: "Lampe 3", available: 3 });
    expect(deck.zoneFilter?.shortfall).toBeNull();
  });

  it("US-ENT-07 says so and offers the proposal when fewer candidates than the buffer remain", async () => {
    const deps = depsWith({ "Ficus a": 3, "Ficus b": 4 }, 2);
    const deck = await suggestions(deps, "anna", "Europe/Berlin", { zone: 3 });
    expect(deck.zoneFilter?.available).toBe(1);
    expect(deck.zoneFilter?.shortfall?.text).toContain("Lampe 3");
    expect(deck.zoneFilter?.shortfall?.nextAction).toContain("vorschlagen");
  });

  it("US-ENT-07 reads the buffer from the account and falls back to the default (2)", async () => {
    const one = await suggestions(depsWith({ "Ficus a": 3 }, 1), "anna", "Europe/Berlin", {
      zone: 3,
    });
    expect(one.zoneFilter?.shortfall).toBeNull();
    const dflt = await suggestions(depsWith({ "Ficus a": 3 }), "anna", "Europe/Berlin", {
      zone: 3,
    });
    expect(dflt.zoneFilter?.shortfall).not.toBeNull();
  });

  it("US-ENT-07 an empty zone gives an empty deck that still carries the shortfall (nothing disappears silently, P-10)", async () => {
    const deck = await suggestions(depsWith({ "Ficus a": 4 }), "anna", "Europe/Berlin", {
      zone: 3,
    });
    expect(deck.suggestions).toEqual([]);
    expect(deck.zoneFilter?.shortfall).not.toBeNull();
  });

  const wished = async (...species: string[]) => {
    const wishes = new InMemoryWishes();
    for (const name of species)
      await wishes.create("anna", {
        name,
        nameKey: wishNameKey(name),
        german: null,
        targetZoneId: null,
        difficulty: null,
        reasoning: null,
        imageUrl: null,
        imageSource: null,
        license: null,
      });
    return wishes;
  };

  it("US-ENT-07 a catalog without a species of the zone gives its own reason that names the zone (F-0239)", async () => {
    const deck = await suggestions(depsWith({ "Ficus a": 4 }), "anna", "Europe/Berlin", {
      zone: 3,
    });
    expect(deck.suggestions).toEqual([]);
    expect(deck.empty?.reason).toBe("zone_catalog_empty");
    expect(deck.empty?.text).toBe("Im Katalog passt noch keine Art zu Lampe 3.");
    expect(deck.empty?.nextAction).toContain("vorschlagen");
  });

  it("US-ENT-07 a zone without a name of the account is called 'Zone n' in the reason", async () => {
    const deps = { ...depsWith({ "Ficus a": 4 }), stock: { stock: async () => [] } };
    const deck = await suggestions(deps, "anna", "Europe/Berlin", { zone: 2 });
    expect(deck.empty?.reason).toBe("zone_catalog_empty");
    // The label holds a no-break space between "Zone" and the number (US-ENT-07): the line does not break inside it.
    expect(deck.empty?.text).toBe("Im Katalog passt noch keine Art zu Zone\u00a02.");
  });

  it("US-ENT-07 an account that decided every species of the zone gets the other reason (F-0239)", async () => {
    const wishes = await wished("Ficus a", "Ficus c");
    const deps = depsWith({ "Ficus a": 2, "Ficus b": 3, "Ficus c": 2 }, undefined, wishes);
    const deck = await suggestions(deps, "anna", "Europe/Berlin", { zone: 2 });
    expect(deck.suggestions).toEqual([]);
    expect(deck.empty?.reason).toBe("zone_all_decided");
    expect(deck.empty?.text).toBe("Du hast alle passenden Arten schon entschieden.");
    expect(deck.empty?.nextAction).not.toBe("");
  });

  it("US-ENT-07 the two zone reasons differ from the reason of a deck without a zone filter", async () => {
    const wishes = await wished("Ficus a");
    const decided = await suggestions(
      depsWith({ "Ficus a": 2 }, undefined, wishes),
      "anna",
      "Europe/Berlin",
    );
    expect(decided.empty?.reason).toBe("all_decided");
    expect(decided.zoneFilter).toBeNull();
  });

  it("US-ENT-07 a later deck of a zone with candidates left stays 'deck_exhausted'", async () => {
    const deps = depsWith({ "Ficus a": 3, "Ficus b": 3, "Ficus c": 3 });
    const deck = await suggestions(deps, "anna", "Europe/Berlin", { zone: 3, deck: 2 });
    expect(deck.suggestions).toEqual([]);
    expect(deck.empty?.reason).toBe("deck_exhausted");
  });

  it("US-ENT-07 a zone deck with cards has no reason for an empty deck", async () => {
    const deck = await suggestions(depsWith({ "Ficus a": 3 }), "anna", "Europe/Berlin", {
      zone: 3,
    });
    expect(deck.empty).toBeNull();
  });

  it("US-ENT-07 the shortfall text says how many species are left and shows no buffer or 'nur 0' (SG-COPY-05)", async () => {
    const texts = await Promise.all(
      [{}, { "Ficus a": 3 }, { "Ficus a": 3, "Ficus b": 3 }].map(async (zoneOf, i) => {
        const deck = await suggestions(
          depsWith({ "Ficus z": 4, ...zoneOf }, i === 2 ? 3 : 2),
          "anna",
          "Europe/Berlin",
          { zone: 3 },
        );
        return deck.zoneFilter?.shortfall;
      }),
    );
    expect(texts.map((t) => t?.text)).toEqual([
      "Für Lampe 3 ist keine passende Art mehr offen.",
      "Für Lampe 3 ist nur noch 1 passende Art offen.",
      "Für Lampe 3 sind nur noch 2 passende Arten offen.",
    ]);
    for (const t of texts) {
      expect(`${t?.text} ${t?.nextAction}`).not.toMatch(/Puffer|nur 0|Katalog, „/);
      expect(t?.nextAction).toContain("vorschlagen");
    }
  });

  it("US-ENT-07 without a filter the deck carries no zone filter", async () => {
    const deck = await suggestions(depsWith({ "Ficus a": 3 }), "anna", "Europe/Berlin");
    expect(deck.zoneFilter).toBeNull();
  });
});

describe("US-ENT-09 attributes with their sources on the card", () => {
  const deps = {
    ownership: {
      specimens: { list: async () => [] },
      species: { find: async () => null, findMany: async () => [] },
    },
    tree: {
      tree: async () => [row("Aloe vera", "Asphodelaceae"), row("Ficus a")],
      facts: async () => [],
      appRarity: async () => ({ participants: 0, owners: new Map() }),
    },
    wishes: new InMemoryWishes(),
  };
  const evidence = {
    source: "wikidata",
    url: "https://www.wikidata.org/wiki/Q42",
    license: "CC0-1.0",
    retrievedAt: "2026-10-18",
  } as const;

  it("US-ENT-09 shows a stored value with its source and marks it unreviewed; other species and fields stay unknown", async () => {
    const asked: (readonly string[])[] = [];
    const attributes = {
      forSpecies: async (names: readonly string[]) => {
        asked.push(names);
        return [
          { species: "Aloe vera", field: "growthSize" as const, value: "small" as const, evidence },
        ];
      },
    };
    const deck = await suggestions({ ...deps, attributes }, "anna", "Europe/Berlin");
    const aloe = deck.suggestions.find((s) => s.species === "Aloe vera");
    const ficus = deck.suggestions.find((s) => s.species === "Ficus a");
    expect(asked).toHaveLength(1);
    expect(aloe?.attributes).toEqual({
      humidity: null,
      minTemperature: null,
      toxicToPets: null,
      growthSize: "small",
      lightDescription: null,
    });
    expect(aloe?.attributeSources).toEqual([
      {
        field: "growthSize",
        source: "wikidata",
        url: evidence.url,
        license: "CC0-1.0",
        retrievedAt: "2026-10-18",
        review: "unreviewed",
      },
    ]);
    expect(ficus?.attributes.growthSize).toBeNull();
    expect(ficus?.attributeSources).toBeUndefined();
  });

  it("US-ENT-09 a stored light statement changes neither light zone, order nor reasons (P-08)", async () => {
    const attributes = {
      forSpecies: async () => [
        {
          species: "Aloe vera",
          field: "lightDescription" as const,
          value: "direct_sun" as const,
          evidence,
        },
      ],
    };
    const plain = await suggestions(deps, "anna", "Europe/Berlin");
    const withLight = await suggestions({ ...deps, attributes }, "anna", "Europe/Berlin");
    const strip = (d: typeof plain) =>
      d.suggestions.map((s) => [s.species, s.lightZone, s.reasons, s.exploration]);
    expect(strip(withLight)).toEqual(strip(plain));
    expect(
      withLight.suggestions.find((s) => s.species === "Aloe vera")?.attributes.lightDescription,
    ).toBe("direct_sun");
  });

  it("US-ENT-09 without a store every attribute is unknown and no source is claimed (P-08)", async () => {
    const deck = await suggestions(deps, "anna", "Europe/Berlin");
    expect(deck.suggestions.every((s) => s.attributeSources === undefined)).toBe(true);
  });
});
