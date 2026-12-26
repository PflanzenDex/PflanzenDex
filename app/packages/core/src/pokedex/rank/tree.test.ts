import { describe, expect, it } from "vitest";
import type { SpeciesFacts, TaxonCardRow } from "../cards";
import { milestoneOverview, milestones } from "../milestones";
import { collectorProgress } from "./rank";
import { milestoneTreeOf, pokedexTreeOf, treeTotalsOf, type TreeRow } from "./tree";

const taxon = (latinName: string, family: string | null, order: string | null): TaxonCardRow => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  family,
  order,
  summary: null,
  summaryLanguage: null,
  imageUrl: null,
  pageUrl: null,
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null },
});

const facts = (latinName: string, germanName: string | null): SpeciesFacts => ({
  speciesId: `id-${latinName}`,
  latinName,
  germanName,
  difficulty: null,
  lightZone: null,
});

const row = (latin: string, family: string | null, order: string | null): TreeRow => ({
  speciesId: null,
  latin,
  german: null,
  family,
  genus: latin.split(" ")[0] ?? latin,
  order,
});

describe("US-POK-11 the tree rows of the progress", () => {
  it("US-POK-11 before the first taxonomy build there is no tree, so nothing is invented (P-08)", () => {
    expect(pokedexTreeOf(null, [])).toBeNull();
  });

  it("US-POK-11 a row carries the species id of the approved catalog, null without one (no species page)", () => {
    const tree = pokedexTreeOf(
      [taxon("Citrus limon", null, null), taxon("Aloe vera", null, null)],
      [facts("Citrus limon", null)],
    );
    expect(tree?.species.map((s) => [s.latin, s.speciesId])).toEqual([
      ["Aloe vera", null],
      ["Citrus limon", "id-Citrus limon"],
    ]);
  });

  it("US-POK-10 · US-POK-11 a built tree lists every species with its family, genus, order and the short German name", () => {
    const tree = pokedexTreeOf(
      [
        taxon("Opuntia microdasys", "Cactaceae", "Caryophyllales"),
        taxon("Citrus limon", null, null),
      ],
      [facts("Citrus limon", "Zitrone (Citrus)"), facts("Opuntia microdasys", null)],
    );
    expect(tree).toEqual({
      species: [
        {
          speciesId: "id-Citrus limon",
          latin: "Citrus limon",
          german: "Zitrone",
          family: null,
          familyGerman: null,
          genus: "Citrus",
          order: null,
        },
        {
          speciesId: "id-Opuntia microdasys",
          latin: "Opuntia microdasys",
          german: null,
          family: "Cactaceae",
          familyGerman: null,
          genus: "Opuntia",
          order: "Caryophyllales",
        },
      ],
    });
  });

  it("US-POK-11 the rows come in Latin name order, whatever order the tree was read in", () => {
    const a = pokedexTreeOf([taxon("Zeta zeta", "F", "O"), taxon("Alpha alpha", "F", "O")], []);
    const b = pokedexTreeOf([taxon("Alpha alpha", "F", "O"), taxon("Zeta zeta", "F", "O")], []);
    expect(a).toEqual(b);
    expect(a?.species.map((s) => s.latin)).toEqual(["Alpha alpha", "Zeta zeta"]);
  });
});

describe("US-POK-10 the totals of the tree", () => {
  const rows = [
    row("Citrus limon", "Rutaceae", "Sapindales"),
    row("Citrus aurantium", "Rutaceae", "Sapindales"),
    row("Opuntia microdasys", "Cactaceae", "Caryophyllales"),
    row("Aloe vera", null, null),
  ];

  it("US-POK-10 the species total counts every species, the orders count the distinct orders (K from the tree)", () => {
    expect(treeTotalsOf(rows, new Set())).toEqual({
      speciesTotal: 4,
      speciesCaught: 0,
      orderTotal: 2,
      ordersDiscovered: 0,
    });
  });

  it("US-POK-10 an order counts as discovered once one of its species is caught; a species without order is no order", () => {
    expect(treeTotalsOf(rows, new Set(["Citrus limon", "Aloe vera"]))).toEqual({
      speciesTotal: 4,
      speciesCaught: 2,
      orderTotal: 2,
      ordersDiscovered: 1,
    });
  });

  it("US-POK-10 the rank and the totals fit together: 2 caught of 4 is 50 %, Setzling is 3 away", () => {
    const totals = treeTotalsOf(rows, new Set(["Citrus limon", "Opuntia microdasys"]));
    expect(collectorProgress(2, totals).species).toEqual({ caught: 2, total: 4, percent: 50 });
    expect(collectorProgress(2, totals).orders).toEqual({ discovered: 2, total: 2 });
  });

  it("US-POK-10 a caught species outside the tree is not counted: N, the percentage and the rank come from the tree only (owner decision 2026-11-07)", () => {
    const totals = treeTotalsOf(rows, new Set(["Citrus limon", "Ficus elastica"]));
    expect(totals.speciesCaught).toBe(1);
    const p = collectorProgress(2, totals);
    expect(p.species).toEqual({ caught: 1, total: 4, percent: 25 });
    expect(p.notInTree).toBe(1);
    expect(p.rank).toBe("seedling");
  });

  it("US-POK-10 with every tree species caught the percentage is 100 %, never more, whatever is caught outside the tree", () => {
    const totals = treeTotalsOf(
      rows,
      new Set([
        "Citrus limon",
        "Citrus aurantium",
        "Opuntia microdasys",
        "Aloe vera",
        "Ficus elastica",
      ]),
    );
    const p = collectorProgress(5, totals);
    expect(p.species).toEqual({ caught: 4, total: 4, percent: 100 });
    expect(p.notInTree).toBe(1);
  });

  it("US-POK-10 a Latin name that the tree holds twice counts once in the total and in N", () => {
    const twice = [row("Aloe vera", null, null), row("Aloe vera", null, null)];
    expect(treeTotalsOf(twice, new Set(["Aloe vera"]))).toEqual({
      speciesTotal: 1,
      speciesCaught: 1,
      orderTotal: 0,
      ordersDiscovered: 0,
    });
  });

  it("US-POK-10 a built tree without species has the total zero, not unknown", () => {
    expect(treeTotalsOf([], new Set())).toEqual({
      speciesTotal: 0,
      speciesCaught: 0,
      orderTotal: 0,
      ordersDiscovered: 0,
    });
  });
});

describe("US-POK-11 the groups of the milestones come from the tree", () => {
  const rows: TreeRow[] = [
    {
      speciesId: "limon",
      latin: "Citrus limon",
      german: "Zitrone",
      family: "Rutaceae",
      genus: "Citrus",
      order: "Sapindales",
    },
    {
      speciesId: null,
      latin: "Citrus aurantium",
      german: null,
      family: "Rutaceae",
      genus: "Citrus",
      order: "Sapindales",
    },
    {
      speciesId: null,
      latin: "Opuntia microdasys",
      german: "Hasenohr-Kaktus",
      family: "Cactaceae",
      genus: "Opuntia",
      order: "Caryophyllales",
    },
    {
      speciesId: null,
      latin: "Aloe vera",
      german: null,
      family: null,
      genus: "Aloe",
      order: null,
    },
  ];

  it("US-POK-11 families, genera and orders hold their species; a species without family or order is in none of them", () => {
    const tree = milestoneTreeOf(rows);
    expect(tree.families.map((g) => g.name)).toEqual(["Cactaceae", "Rutaceae"]);
    expect(tree.families.find((g) => g.name === "Rutaceae")?.species).toEqual([
      { latin: "Citrus aurantium", german: null, speciesId: null },
      { latin: "Citrus limon", german: "Zitrone", speciesId: "limon" },
    ]);
    expect(tree.genera.map((g) => g.name)).toEqual(["Aloe", "Citrus", "Opuntia"]);
    expect(tree.orders.map((g) => g.name)).toEqual(["Caryophyllales", "Sapindales"]);
    expect(tree.families.flatMap((g) => g.species.map((s) => s.latin))).not.toContain("Aloe vera");
  });

  it("US-POK-11 a genus or order has no German name of its own, so its title is the Latin name", () => {
    const tree = milestoneTreeOf(rows);
    expect([...tree.genera, ...tree.orders].every((g) => g.german === null)).toBe(true);
  });

  it("US-POK-11 issue 1985 a family with a known German name is titled by it, else by the Latin one", () => {
    const named = rows.map((r) =>
      r.family === "Rutaceae" ? { ...r, familyGerman: "Rautengew\u00e4chse" } : r,
    );
    const titles = milestones(milestoneTreeOf(named), new Map()).filter((m) => m.kind === "family");
    expect([...new Set(titles.map((m) => m.title))].sort()).toEqual([
      "Cactaceae",
      "Rautengew\u00e4chse",
    ]);
  });

  it("US-POK-11 issue 1985 the groups stand in the order of the names they show, not of the Latin ones", () => {
    const families: readonly (readonly [string, string | null])[] = [
      ["Araceae", "Aronstabgew\u00e4chse"],
      ["Asphodelaceae", "Affodillgew\u00e4chse"],
      ["Cactaceae", "Kakteengew\u00e4chse"],
      ["Crassulaceae", "Dickblattgew\u00e4chse"],
      ["Moraceae", null],
    ];
    const named = families.map(([family, familyGerman]) => ({
      ...row(`${family} sp`, family, null),
      familyGerman,
    }));
    expect(milestoneTreeOf(named).families.map((g) => g.name)).toEqual([
      "Asphodelaceae",
      "Araceae",
      "Crassulaceae",
      "Cactaceae",
      "Moraceae",
    ]);
  });

  it("US-POK-11 the groups do not depend on the order of the rows (the same milestones on every read)", () => {
    expect(milestoneTreeOf([...rows].reverse())).toEqual(milestoneTreeOf(rows));
  });

  it("US-POK-11 the targets of the tree reach the milestones: a family of four has a connoisseur target of two", () => {
    const four: TreeRow[] = ["A a", "A b", "A c", "A d"].map((latin) => ({
      speciesId: null,
      latin,
      german: null,
      family: "Testaceae",
      genus: "A",
      order: null,
    }));
    const list = milestones(milestoneTreeOf(four), new Map([["A a", "2026-01-01"]]));
    expect(list.find((m) => m.id === "family:Testaceae:connoisseur")).toMatchObject({
      current: 1,
      target: 2,
      remaining: 1,
    });
    expect(milestoneOverview(list).open.length).toBeGreaterThan(0);
  });
});
