import { describe, expect, it } from "vitest";
import { entriesOf, genusSizesOf, type Entry, type Kind } from "./draw";
import { mixOf, type Taste } from "./mix";
import { suggestionFor } from "./reasons";
import { cardsOf, rowsOf, speciesName } from "./test-helpers";

/**
 * The entries after one Yes (Ficus, Familie0) and one No (Monstera, Familie1): Familie0 is near, the untouched families
 * are fresh, and Familie1 is open (taken by the No, but not liked enough to be near).
 */
async function entriesAfterChoices(): Promise<{ entries: Entry[]; taste: Taste }> {
  const cards = await cardsOf(rowsOf(30));
  const yes = [speciesName(0)];
  const no = [speciesName(1)];
  const decided = [...yes, ...no];
  const mix = mixOf({ cards, yes, no, names: decided, postponed: [] });
  const pool = cards.filter((c) => !decided.includes(c.species));
  return { entries: entriesOf(pool, mix, genusSizesOf(pool)), taste: mix.taste };
}

const dealt = (entry: Entry, kind: Kind) => ({ ...entry, kind });

describe("US-ENT-12 the reasons of a card of the stack", () => {
  it("US-ENT-12 marks a card dealt from a fresh family as something different, led by its family reason", async () => {
    const { entries, taste } = await entriesAfterChoices();
    const fresh = entries.find((e) => e.fresh && e.card.family !== null);
    expect(fresh).toBeDefined();
    if (!fresh) return;
    const s = suggestionFor(dealt(fresh, "fresh"), taste.tally, []);
    expect(s.exploration).toBe(true);
    expect(s.reasons[0]).toBe(
      `Aus der Familie ${fresh.card.family} hast du noch keine Art im Pokédex.`,
    );
    expect(s.reasons.length).toBeLessThanOrEqual(3);
  });

  it("US-ENT-12 leads a card dealt as near with the preference it resembles", async () => {
    const { entries, taste } = await entriesAfterChoices();
    const near = entries.find((e) => e.near);
    expect(near).toBeDefined();
    if (!near) return;
    const s = suggestionFor(dealt(near, "near"), taste.tally, []);
    expect(s.exploration).toBe(false);
    expect(s.reasons[0]).toMatch(/auf der Wunschliste\.$/);
  });

  it("US-ENT-12 gives an open card no family lead and no percentage, even from a fresh family", async () => {
    const { entries, taste } = await entriesAfterChoices();
    const open = entries.find((e) => !e.near && !e.fresh);
    expect(open).toBeDefined();
    if (!open) return;
    const s = suggestionFor(dealt(open, "open"), taste.tally, []);
    expect(s.exploration).toBe(false);
    expect(s.reasons.join(" ")).not.toContain("Aus der Familie");
    for (const reason of s.reasons) expect(reason).not.toMatch(/%/);
  });

  it("US-ENT-12 does not mark a card of a fresh family as something different when it was dealt as open", async () => {
    const { entries, taste } = await entriesAfterChoices();
    const fresh = entries.find((e) => e.fresh && e.card.family !== null);
    if (!fresh) throw new Error("no fresh card");
    const s = suggestionFor(dealt(fresh, "open"), taste.tally, []);
    expect(s.exploration).toBe(false);
    expect(s.reasons.join(" ")).not.toContain("Aus der Familie");
  });
});
