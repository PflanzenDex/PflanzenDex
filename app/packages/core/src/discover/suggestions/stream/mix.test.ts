import { describe, expect, it } from "vitest";
import type { CollectorCard } from "../../../pokedex";
import { averageOf, laterFactorOf, likeOf, mixOf } from "./mix";
import { cardNamed, cardsOf, rowsOf, speciesName } from "./test-helpers";

describe("US-ENT-12 the learning mix of the stack", () => {
  it("US-ENT-12 smooths the average like rate with five pseudo-decisions at one half", () => {
    expect(averageOf(0, 0)).toBeCloseTo(1 / 5);
    expect(averageOf(1, 0)).toBeCloseTo(2 / 6);
  });

  it("US-ENT-12 gives a liked species a higher like rate than an untouched one and a disliked one a lower", async () => {
    const cards = await cardsOf(rowsOf(30));
    const yes = [speciesName(0)];
    const no = [speciesName(1)];
    const mix = mixOf({ cards, yes, no, names: yes, postponed: [] });
    const like = (i: number) => likeOf(mix.taste, cardNamed(cards, speciesName(i)));
    expect(like(0)).toBeGreaterThan(like(2));
    expect(like(1)).toBeLessThan(like(2));
  });

  it("US-ENT-12 counts the Later factor down to zero for a new put-off and grows it with each later decision", () => {
    expect(laterFactorOf(undefined)).toBe(1);
    const put = (since: number, times = 1) => ({
      name: "Ficus a",
      times,
      postponedAt: new Date(0),
      since,
    });
    expect(laterFactorOf(put(0))).toBe(0);
    expect(laterFactorOf(put(30))).toBeCloseTo(0.25);
    expect(laterFactorOf(put(60))).toBeGreaterThan(laterFactorOf(put(30)));
    expect(laterFactorOf(put(30, 2))).toBeCloseTo(0.125);
  });

  it("US-ENT-12 has a Yes only once the keeper decided a species as liked", async () => {
    const cards = await cardsOf(rowsOf(4));
    expect(mixOf({ cards, yes: [], no: [], names: [], postponed: [] }).hasYes).toBe(false);
    expect(mixOf({ cards, yes: [speciesName(0)], no: [], names: [], postponed: [] }).hasYes).toBe(
      true,
    );
  });

  it("US-ENT-12 leaves the families of caught, wished and put-off species out of the fresh families", async () => {
    const cards = await cardsOf(rowsOf(30));
    const caught: CollectorCard = { ...cardNamed(cards, speciesName(2)), state: "caught" };
    const mix = mixOf({
      cards: cards.map((c) => (c.species === caught.species ? caught : c)),
      yes: [speciesName(0)],
      no: [],
      names: [speciesName(0)],
      postponed: [{ name: speciesName(4), times: 1, postponedAt: new Date(0), since: 0 }],
    });
    expect(mix.fresh(cardNamed(cards, speciesName(0)).family)).toBe(false);
    expect(mix.fresh(cardNamed(cards, speciesName(4)).family)).toBe(false);
    expect(mix.fresh(caught.family)).toBe(false);
    expect(mix.fresh(cardNamed(cards, speciesName(1)).family)).toBe(true);
    expect(mix.fresh(null)).toBe(false);
  });
});
