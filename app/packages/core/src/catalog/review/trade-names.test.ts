import { describe, expect, it } from "vitest";
import { speciesLoad } from "../species";
import { FULL, ReviewWorld } from "../test-helpers";
import { catalogList } from "./list";

const SHOP = {
  source: "shop" as const,
  link: "https://shop.example/monstera-galaxy",
  license: "all-rights-reserved",
  retrievedOn: "2026-12-01",
};

async function entryOf(w: ReviewWorld, caseId: string) {
  const r = await catalogList(w.reviews, w.species, "reviewer");
  if (!r.ok) throw new Error(r.error.code);
  return r.value.entries.find((e) => e.reviewCase.id === caseId);
}

describe("US-VAR-01 trade names of a proposal in the review list", () => {
  it("US-VAR-01 lists every trade name of an entry without a cultivar, with its source, and names no earlier name when it was never renamed", async () => {
    const w = new ReviewWorld();
    const p = await w.proposeSpecies("keeper");
    w.reviews.tradeNameRecords.push(
      { speciesId: p.speciesId, name: "Monstera Galaxy", source: SHOP },
      { speciesId: p.speciesId, name: "Monstera Sky", source: null },
    );
    const entry = await entryOf(w, p.caseId);
    expect(entry?.tradeNames).toEqual([
      { name: "Monstera Galaxy", source: SHOP, fromName: null },
      { name: "Monstera Sky", source: null, fromName: null },
    ]);
  });

  it("US-VAR-01 a renamed proposal shows its trade names without sources and names the Latin name they were listed under", async () => {
    const w = new ReviewWorld();
    const p = await w.proposeSpecies("keeper", {
      ...FULL,
      latinName: "Dracaena sanderiana",
      synonyms: [],
    });
    const current = await speciesLoad(w.species, "keeper", p.speciesId);
    if (!current) throw new Error("species.not_found");
    w.reviews.history.push({
      caseId: p.caseId,
      reason: "Falscher Name",
      decidedAt: "2026-12-01T10:00:00Z",
      previous: { ...current, latinName: "Dracaena trifasciata" },
      previousTradeNames: ["Monstera Galaxy"],
    });
    w.reviews.tradeNameRecords.push({
      speciesId: p.speciesId,
      name: "Monstera Galaxy",
      source: null,
    });
    const entry = await entryOf(w, p.caseId);
    expect(entry?.tradeNames).toEqual([
      { name: "Monstera Galaxy", source: null, fromName: "Dracaena trifasciata" },
    ]);
  });

  it("US-VAR-01 a quote or case change of the Latin name is no rename, so no earlier name is named", async () => {
    const w = new ReviewWorld();
    const p = await w.proposeSpecies("keeper", {
      ...FULL,
      latinName: "Dracaena 'Sanderiana'",
      synonyms: [],
    });
    const current = await speciesLoad(w.species, "keeper", p.speciesId);
    if (!current) throw new Error("species.not_found");
    w.reviews.history.push({
      caseId: p.caseId,
      reason: "Schreibweise",
      decidedAt: "2026-12-01T10:00:00Z",
      previous: { ...current, latinName: "DRACAENA SANDERIANA" },
      previousTradeNames: ["Monstera Galaxy"],
    });
    w.reviews.tradeNameRecords.push({
      speciesId: p.speciesId,
      name: "Monstera Galaxy",
      source: SHOP,
    });
    const entry = await entryOf(w, p.caseId);
    expect(entry?.tradeNames).toEqual([{ name: "Monstera Galaxy", source: SHOP, fromName: null }]);
  });

  it("US-VAR-01 after two renames the earliest Latin name that held the trade name is named", async () => {
    const w = new ReviewWorld();
    const p = await w.proposeSpecies("keeper", {
      ...FULL,
      latinName: "Dracaena sanderiana",
      synonyms: [],
    });
    const current = await speciesLoad(w.species, "keeper", p.speciesId);
    if (!current) throw new Error("species.not_found");
    // The fake keeps the order it is given; the database returns the history oldest first.
    w.reviews.history.push(
      {
        caseId: p.caseId,
        reason: "Erste Runde",
        decidedAt: "2026-12-01T10:00:00Z",
        previous: { ...current, latinName: "Dracaena trifasciata" },
        previousTradeNames: ["Monstera Galaxy"],
      },
      {
        caseId: p.caseId,
        reason: "Zweite Runde",
        decidedAt: "2026-12-02T10:00:00Z",
        previous: { ...current, latinName: "Dracaena cylindrica" },
        previousTradeNames: ["Monstera Galaxy"],
      },
    );
    w.reviews.tradeNameRecords.push({
      speciesId: p.speciesId,
      name: "Monstera Galaxy",
      source: null,
    });
    const entry = await entryOf(w, p.caseId);
    expect(entry?.tradeNames[0]?.fromName).toBe("Dracaena trifasciata");
  });

  it("US-VAR-01 a trade name that no earlier values held names no earlier Latin name", async () => {
    const w = new ReviewWorld();
    const p = await w.proposeSpecies("keeper", {
      ...FULL,
      latinName: "Dracaena sanderiana",
      synonyms: [],
    });
    const current = await speciesLoad(w.species, "keeper", p.speciesId);
    if (!current) throw new Error("species.not_found");
    w.reviews.history.push({
      caseId: p.caseId,
      reason: "Falscher Name",
      decidedAt: "2026-12-01T10:00:00Z",
      previous: { ...current, latinName: "Dracaena trifasciata" },
      previousTradeNames: ["Andere Sorte"],
    });
    w.reviews.tradeNameRecords.push({
      speciesId: p.speciesId,
      name: "Monstera Galaxy",
      source: SHOP,
    });
    const entry = await entryOf(w, p.caseId);
    expect(entry?.tradeNames).toEqual([{ name: "Monstera Galaxy", source: SHOP, fromName: null }]);
  });
});
