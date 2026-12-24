import { describe, expect, it } from "vitest";
import { entriesOf, genusSizesOf } from "./draw";
import { mixOf } from "./mix";
import { drawPage } from "./page";
import { cardsOf, rowsOf, speciesName } from "./test-helpers";

async function poolOf(count: number) {
  const cards = await cardsOf(rowsOf(count));
  const mix = mixOf({ cards, yes: [], no: [], names: [], postponed: [] });
  return { mix, pool: entriesOf(cards, mix, genusSizesOf(cards)) };
}

describe("US-ENT-12 the page of the stack", () => {
  it("US-ENT-12 never draws a card the client holds", async () => {
    const { mix, pool } = await poolOf(10);
    const hold = [speciesName(0), speciesName(3)];
    const page = drawPage({ pool, mix, state: "anna", limit: 10, hold, history: [] });
    const got = page.cards.map((e) => e.card.species);
    expect(got).toHaveLength(8);
    for (const name of hold) expect(got).not.toContain(name);
    expect(page.more).toBe(false);
  });

  it("US-ENT-12 says more while a candidate is left beyond the page", async () => {
    const { mix, pool } = await poolOf(10);
    const page = drawPage({ pool, mix, state: "anna", limit: 3, hold: [], history: [] });
    expect(page.cards).toHaveLength(3);
    expect(page.more).toBe(true);
  });

  it("US-ENT-12 gives the same page for the same state, hold and limit", async () => {
    const { mix, pool } = await poolOf(12);
    const input = { pool, mix, state: "anna|", limit: 5, hold: [speciesName(1)], history: [] };
    const first = drawPage(input).cards.map((e) => e.card.species);
    expect(drawPage(input).cards.map((e) => e.card.species)).toEqual(first);
  });

  it("US-ENT-12 gives no card and no more for an empty pool", () => {
    const mix = mixOf({ cards: [], yes: [], no: [], names: [], postponed: [] });
    expect(drawPage({ pool: [], mix, state: "anna", limit: 3, hold: [], history: [] })).toEqual({
      cards: [],
      more: false,
    });
  });
});
