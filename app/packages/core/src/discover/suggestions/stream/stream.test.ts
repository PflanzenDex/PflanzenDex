import { describe, expect, it } from "vitest";
import { InMemoryWishes } from "../../../wishlist/test-helpers";
import { InMemoryPostponements } from "../../postponement/test-helpers";
import type { Suggestion } from "../types";
import { decideAs, depsOf, nextMoment, names, rowsOf, speciesName, TZ } from "./test-helpers";
import { suggestionStream } from "./stream";
import type { StreamDependencies, StreamOptions } from "./types";

/** A catalog of `count` species with its wishes, postponements and deps; zone 3 unless named. */
function setup(count: number, zones: Record<string, number> = {}) {
  const wishes = new InMemoryWishes();
  const memory = new InMemoryPostponements();
  const rows = rowsOf(count);
  return { wishes, memory, rows, deps: depsOf(wishes, rows, memory, zones) };
}

/** One read of the stack of "anna" (or `userId`), limit 10 and no hold unless named. */
const read = (
  deps: StreamDependencies,
  options: Partial<StreamOptions> = {},
  userId = "anna",
  timeZone = TZ,
) => suggestionStream(deps, userId, timeZone, { limit: 10, hold: [], ...options });

/** The client reads the whole stack: each read holds the cards before it, until a read gives no card. */
async function walkStack(deps: StreamDependencies, limit: number): Promise<Suggestion[]> {
  const out: Suggestion[] = [];
  for (let i = 0; i < 100; i++) {
    const page = await read(deps, { limit, hold: out.map((s) => s.species) });
    if (page.suggestions.length === 0) return out;
    out.push(...page.suggestions);
  }
  throw new Error("the stack did not end");
}

describe("US-ENT-12 the stack reads its cards from the learning mix", () => {
  it("US-ENT-12 deals random plants, not the catalog order, while the keeper has no Yes", async () => {
    const { deps, rows } = setup(30);
    const page = await read(deps, { limit: 10 });
    const got = names(page.suggestions);
    expect(got).toHaveLength(10);
    expect(got).not.toEqual(rows.slice(0, 10).map((r) => r.latinName));
    expect(got).not.toEqual([...got].sort());
    for (const s of page.suggestions) {
      expect(s.exploration).toBe(false);
      expect(s.reasons.join(" ")).not.toContain("auf der Wunschliste");
    }
  });

  it("US-ENT-12 gives the same cards for the same account data, hold and limit, on any day", async () => {
    const { deps } = setup(30);
    const hold = [speciesName(4)];
    const first = names((await read(deps, { limit: 6, hold })).suggestions);
    const otherDay = {
      ...deps,
      clock: () => new Date("2027-01-01T00:00:00Z"),
    };
    const second = names(
      (await suggestionStream(otherDay, "anna", "America/New_York", { limit: 6, hold }))
        .suggestions,
    );
    expect(second).toEqual(first);
  });

  it("US-ENT-12 never hands out a card the client holds", async () => {
    const { deps } = setup(12);
    const held = names((await read(deps, { limit: 4 })).suggestions);
    const next = names((await read(deps, { limit: 10, hold: held })).suggestions);
    for (const name of held) expect(next).not.toContain(name);
    expect(next).toHaveLength(8);
  });

  it("US-ENT-12 counts a Yes for the cards read after it, and the decided card leaves the stack", async () => {
    const { deps, memory } = setup(30);
    const before = names((await read(deps, { limit: 10 })).suggestions);
    const decided = before[0] ?? "";
    expect((await decideAs(deps, memory, decided, "yes")).ok).toBe(true);
    const after = names((await read(deps, { limit: 10 })).suggestions);
    expect(after).not.toContain(decided);
    expect(after).not.toEqual(before.slice(1));
  });

  it("US-ENT-12 accepts a card the stack handed out when the keeper decides it", async () => {
    const { deps, memory } = setup(10);
    const card = (await read(deps, { limit: 1 })).suggestions[0];
    expect(card).toBeDefined();
    expect((await decideAs(deps, memory, card?.species ?? "", "yes")).ok).toBe(true);
  });

  it("US-ENT-12 leaves a Später species out of the first cards and deals it last", async () => {
    const { deps, memory } = setup(6);
    const put = speciesName(0);
    expect((await decideAs(deps, memory, put, "later")).ok).toBe(true);
    const five = names((await read(deps, { limit: 5 })).suggestions);
    expect(five).not.toContain(put);
    const all = names((await read(deps, { limit: 10 })).suggestions);
    expect(all).toHaveLength(6);
    expect(all.at(-1)).toBe(put);
  });

  it("US-ENT-12 keeps a Später species out of the stack once the keeper wishes it with Yes", async () => {
    const { deps, memory } = setup(4);
    const put = speciesName(1);
    expect((await decideAs(deps, memory, put, "later")).ok).toBe(true);
    expect((await decideAs(deps, memory, put, "yes")).ok).toBe(true);
    const all = names((await read(deps, { limit: 10 })).suggestions);
    expect(all).not.toContain(put);
    expect(all).toHaveLength(3);
  });

  it("US-ENT-12 deals the species put off longest ago first when only put-off species are left", async () => {
    const { wishes, memory, rows } = setup(2);
    const ticking = { ...depsOf(wishes, rows, memory), clock: nextMoment };
    const [a, b] = [speciesName(0), speciesName(1)];
    expect((await decideAs(ticking, memory, a, "later")).ok).toBe(true);
    expect((await decideAs(ticking, memory, b, "later")).ok).toBe(true);
    const page = await read(ticking, { limit: 10 });
    expect(names(page.suggestions)).toEqual([a, b]);
    expect(page.empty).toBeNull();
    expect(page.more).toBe(false);
  });

  it("US-ENT-12 decides every card of the catalog, on several reads, and then ends with all_decided", async () => {
    const { deps, memory, rows } = setup(5);
    const decided: string[] = [];
    for (let i = 0; i < 20; i++) {
      const card = (await read(deps, { limit: 3 })).suggestions[0];
      if (!card) break;
      decided.push(card.species);
      expect((await decideAs(deps, memory, card.species, i % 2 === 0 ? "yes" : "no")).ok).toBe(
        true,
      );
    }
    expect([...decided].sort()).toEqual(rows.map((r) => r.latinName).sort());
    const end = await read(deps, { limit: 10 });
    expect(end.suggestions).toEqual([]);
    expect(end.empty?.reason).toBe("all_decided");
    expect(end.more).toBe(false);
  });

  it("US-ENT-12 says more while a candidate is left beyond the held cards and this page", async () => {
    const { deps } = setup(3);
    expect((await read(deps, { limit: 2 })).more).toBe(true);
    expect((await read(deps, { limit: 3 })).more).toBe(false);
  });

  it("US-ENT-12 gives no card and no empty reason when the client holds every candidate left", async () => {
    const { deps } = setup(3);
    const all = names((await read(deps, { limit: 3 })).suggestions);
    const page = await read(deps, { limit: 3, hold: all });
    expect(page.suggestions).toEqual([]);
    expect(page.empty).toBeNull();
    expect(page.more).toBe(false);
  });

  it("US-ENT-12 names catalog_empty when the account has no candidate at all", async () => {
    const { deps } = setup(0);
    const page = await read(deps, { limit: 3 });
    expect(page.suggestions).toEqual([]);
    expect(page.empty?.reason).toBe("catalog_empty");
  });

  it("US-ENT-12 holds only the species of the zone of the filter, drawn the same way", async () => {
    const zones: Record<string, number> = {};
    for (let i = 0; i < 6; i++) zones[speciesName(i)] = i < 3 ? 2 : 3;
    const { deps } = setup(6, zones);
    const page = await read(deps, { limit: 10, zone: 2 });
    expect(names(page.suggestions).sort()).toEqual([0, 1, 2].map(speciesName).sort());
    expect(page.zoneFilter).not.toBeNull();
    expect(page.more).toBe(false);
  });

  it("US-ENT-12 keeps the decisions and postponements of one account out of the stack of another", async () => {
    const { deps, memory } = setup(8);
    const before = names((await read(deps, { limit: 8 }, "ben")).suggestions);
    expect((await decideAs(deps, memory, speciesName(0), "yes")).ok).toBe(true);
    expect((await decideAs(deps, memory, speciesName(1), "later")).ok).toBe(true);
    const after = names((await read(deps, { limit: 8 }, "ben")).suggestions);
    expect(after).toEqual(before);
  });

  it("US-ENT-12 brings a species back to the stack when Rückgängig takes its Yes back", async () => {
    const { deps, memory, wishes } = setup(3);
    const x = speciesName(0);
    expect((await decideAs(deps, memory, x, "yes")).ok).toBe(true);
    expect(names((await read(deps, { limit: 10 })).suggestions)).not.toContain(x);
    wishes.rows.splice(
      wishes.rows.findIndex((r) => r.name === x),
      1,
    );
    expect(names((await read(deps, { limit: 10 })).suggestions)).toContain(x);
  });

  it("US-ENT-12 leads a fresh-family card with its family reason and marks it as something different", async () => {
    const { deps, memory } = setup(30);
    expect((await decideAs(deps, memory, speciesName(0), "yes")).ok).toBe(true);
    const cards = await walkStack(deps, 3);
    const fresh = cards.filter((s) => s.exploration);
    expect(fresh.length).toBeGreaterThan(0);
    for (const s of fresh) {
      expect(s.reasons[0]).toMatch(/^Aus der Familie .+ hast du noch keine Art im Pokédex\.$/);
    }
    for (const s of cards.filter((s) => !s.exploration)) {
      expect(s.reasons.join(" ")).not.toContain("Aus der Familie");
    }
  });

  it("US-ENT-12 leads a near card with the preference it resembles, and no reason holds a percentage", async () => {
    const { deps, memory } = setup(30);
    expect((await decideAs(deps, memory, speciesName(0), "yes")).ok).toBe(true);
    const cards = await walkStack(deps, 3);
    expect(
      cards.filter((s) => s.reasons[0]?.includes("auf der Wunschliste")).length,
    ).toBeGreaterThan(0);
    for (const s of cards) for (const reason of s.reasons) expect(reason).not.toMatch(/%/);
  });
});
