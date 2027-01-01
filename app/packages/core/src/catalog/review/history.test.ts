import { describe, expect, it } from "vitest";
import { speciesLoad } from "../species";
import { FULL, ReviewWorld } from "../test-helpers";
import { catalogList } from "./list";

describe("US-BES-10 review list history of a proposed-again case (Q-166)", () => {
  it("US-BES-10 shows each earlier rejection of a case, oldest first, with the values it replaced", async () => {
    const w = new ReviewWorld();
    const p = await w.proposeSpecies("keeper");
    const before = await speciesLoad(w.species, "keeper", p.speciesId);
    if (!before) throw new Error("species.not_found");
    const other = await w.proposeSpecies("other", {
      ...FULL,
      latinName: "Aloe vera",
      germanName: "Aloe",
      synonyms: [],
    });
    // The fake keeps the order it is given; the database returns the history oldest first.
    w.reviews.history.push(
      {
        caseId: p.caseId,
        reason: "Erste Runde",
        decidedAt: "2026-12-01T10:00:00Z",
        previous: { ...before, germanName: "Früher" },
        previousTradeNames: [],
      },
      {
        caseId: p.caseId,
        reason: "Zweite Runde",
        decidedAt: "2026-12-02T10:00:00Z",
        previous: before,
        previousTradeNames: [],
      },
      {
        caseId: other.caseId,
        reason: "Anderer Fall",
        decidedAt: "2026-12-01T09:00:00Z",
        previous: before,
        previousTradeNames: [],
      },
    );
    const r = await catalogList(w.reviews, w.species, "reviewer");
    if (!r.ok) throw new Error(r.error.code);
    const entry = r.value.entries.find((e) => e.reviewCase.id === p.caseId);
    expect(entry?.history.map((h) => h.reason)).toEqual(["Erste Runde", "Zweite Runde"]);
    expect(entry?.history[0]?.previous.germanName).toBe("Früher");
    expect(entry?.history.some((h) => h.reason === "Anderer Fall")).toBe(false);
  });

  it("US-BES-10 a case that was never proposed again has an empty history", async () => {
    const w = new ReviewWorld();
    const p = await w.proposeSpecies("keeper");
    const r = await catalogList(w.reviews, w.species, "reviewer");
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.entries.find((e) => e.reviewCase.id === p.caseId)?.history).toEqual([]);
  });
});
