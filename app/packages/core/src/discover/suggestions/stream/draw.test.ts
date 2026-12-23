import { describe, expect, it } from "vitest";
import type { CollectorCard } from "../../../pokedex";
import { drawOne, entriesOf, genusSizesOf, kindOf, type DrawContext } from "./draw";
import { FRESH_SHARE, mixOf, NEAR_SHARE } from "./mix";
import { hashOf, pickOf, randomOf } from "./random";
import { cardNamed, cardsOf, rowsOf, speciesName } from "./test-helpers";

describe("US-ENT-12 the seeded random numbers of the stack", () => {
  it("US-ENT-12 gives the same numbers for the same seed, each in [0, 1)", () => {
    const a = randomOf(hashOf("account|0"));
    const b = randomOf(hashOf("account|0"));
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      expect(x).toBe(b());
    }
  });

  it("US-ENT-12 seeds different positions of the same account differently", () => {
    expect(hashOf("account|1")).not.toBe(hashOf("account|2"));
  });

  it("US-ENT-12 picks an index in proportion to its weight, and -1 when no weight is positive", () => {
    expect(pickOf([1, 3], 0.1)).toBe(0);
    expect(pickOf([1, 3], 0.5)).toBe(1);
    expect(pickOf([0, 2], 0.99)).toBe(1);
    expect(pickOf([0, 0], 0.5)).toBe(-1);
  });
});

describe("US-ENT-12 the draw of a card", () => {
  it("US-ENT-12 deals the kinds near, fresh and open in the starting shares once the keeper has a Yes", () => {
    const counts = { near: 0, fresh: 0, open: 0 };
    const seeds = 4000;
    for (let s = 0; s < seeds; s++) counts[kindOf(hashOf(`kind-${s}`), true)] += 1;
    expect(counts.near / seeds).toBeCloseTo(NEAR_SHARE, 1);
    expect(counts.fresh / seeds).toBeCloseTo(FRESH_SHARE, 1);
    expect(counts.open / seeds).toBeCloseTo(1 - NEAR_SHARE - FRESH_SHARE, 1);
  });

  it("US-ENT-12 deals only open cards before the first Yes", () => {
    for (let s = 0; s < 200; s++) expect(kindOf(hashOf(`pre-${s}`), false)).toBe("open");
  });

  it("US-ENT-12 never deals a put-off species before the first Yes while other cards are left", async () => {
    const cards = await cardsOf(rowsOf(6));
    const put = speciesName(0);
    const mix = mixOf({
      cards,
      yes: [],
      no: [],
      names: [],
      postponed: [{ name: put, times: 1, postponedAt: new Date(0), since: 0 }],
    });
    const entries = entriesOf(cards, mix, genusSizesOf(cards));
    for (let s = 0; s < 200; s++) {
      const picked = drawOne(entries, { mix, window: [] }, hashOf(`pre-${s}`));
      expect(picked?.card.species).not.toBe(put);
    }
  });

  it("US-ENT-12 deals the species put off longest ago when no card has a weight", async () => {
    const cards = await cardsOf(rowsOf(2));
    const [a, b] = [speciesName(0), speciesName(1)];
    const mix = mixOf({
      cards,
      yes: [],
      no: [],
      names: [],
      postponed: [
        { name: a, times: 1, postponedAt: new Date(1000), since: 0 },
        { name: b, times: 1, postponedAt: new Date(2000), since: 0 },
      ],
    });
    const entries = entriesOf(cards, mix, genusSizesOf(cards));
    expect(drawOne(entries, { mix, window: [] }, hashOf("longest"))?.card.species).toBe(a);
  });

  it("US-ENT-12 gives the same card for the same seed, and the seed alone decides", async () => {
    const cards = await cardsOf(rowsOf(12));
    const mix = mixOf({
      cards,
      yes: [speciesName(0)],
      no: [],
      names: [speciesName(0)],
      postponed: [],
    });
    const pool = cards.filter((c) => c.species !== speciesName(0));
    const entries = entriesOf(pool, mix, genusSizesOf(pool));
    const ctx: DrawContext = { mix, window: [] };
    const first = drawOne(entries, ctx, hashOf("same"));
    expect(drawOne(entries, ctx, hashOf("same"))?.card.species).toBe(first?.card.species);
  });

  it("US-ENT-12 falls back to an open card when no card fits the kind of the draw", async () => {
    const cards = await cardsOf(rowsOf(12));
    const yes = [speciesName(0)];
    const mix = mixOf({ cards, yes, no: [], names: yes, postponed: [] });
    const pool = cards.filter((c) => c.species !== speciesName(0));
    const noNear = entriesOf(pool, mix, genusSizesOf(pool)).map((e) => ({ ...e, near: false }));
    const ctx: DrawContext = { mix, window: [] };
    for (let s = 0; s < 500; s++) {
      expect(drawOne(noNear, ctx, hashOf(`fallback-${s}`))).not.toBeNull();
    }
  });

  it("US-ENT-12 damps the genus of the last cards, so that genus is less likely next", async () => {
    const cards = await cardsOf(rowsOf(30));
    const yes = [speciesName(0)];
    const mix = mixOf({ cards, yes, no: [], names: yes, postponed: [] });
    const pool = cards.filter((c) => c.species !== speciesName(0));
    const entries = entriesOf(pool, mix, genusSizesOf(pool));
    const repeat = cardNamed(cards, speciesName(1));
    const monsteraDraws = (window: readonly CollectorCard[]) => {
      let n = 0;
      for (let s = 0; s < 1500; s++) {
        if (drawOne(entries, { mix, window }, hashOf(`damp-${s}`))?.card.genus === repeat.genus)
          n += 1;
      }
      return n;
    };
    expect(monsteraDraws([repeat])).toBeLessThan(monsteraDraws([]));
  });

  it("US-ENT-12 spreads the weight of a genus with many species by one over the root of its size", async () => {
    const cards = await cardsOf(rowsOf(30));
    const mix = mixOf({ cards, yes: [], no: [], names: [], postponed: [] });
    const entries = entriesOf(cards, mix, genusSizesOf(cards));
    const monstera = entries.find((e) => e.card.genus === "Monstera");
    expect(monstera?.spread).toBeCloseTo(1 / Math.sqrt(3));
  });
});
