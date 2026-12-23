import { describe, expect, it } from "vitest";
import { execute } from "../../../kernel";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import type { TaxonCardRow } from "../../../pokedex";
import { wishNameKey } from "../../../wishlist";
import {
  InMemorySpecimens,
  SpeciesStub,
  testSpecies,
} from "../../../collection/shared/test-helpers";
import { InMemoryWishes } from "../../../wishlist/test-helpers";
import { discoverDecide } from "../../decide";
import { suggestions } from "../suggestions";
import { DECK_SIZE } from "../types";
import { encodeCursor } from "./cursor";
import { suggestionStream } from "./stream";
import type { StreamCursor, StreamDependencies, StreamOptions } from "./types";

// 2026-12-23 11:00 in Berlin: the day of every stream below.
const CLOCK = new Date("2026-12-23T10:00:00Z");
const TZ = "Europe/Berlin";
const TODAY = "2026-12-23";

const row = (latinName: string): TaxonCardRow => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  family: "Moraceae",
  order: "Rosales",
  summary: null,
  summaryLanguage: null,
  imageUrl: null,
  pageUrl: null,
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null },
});
/** The name of catalog row `i`: the epithet is alphabetic, as the species key needs (a digit would not count as a catch). */
const nameOf = (i: number) => `Ficus sp${String.fromCharCode(97 + i)}`;
const rowsOf = (count: number) => Array.from({ length: count }, (_, i) => row(nameOf(i)));

/** The creation day of a manual wish of the test: the in-memory rows keep none, so `manualToday` records it beside the row. */
const createdDays = new WeakMap<object, string>();

/**
 * The deps of the stream: the catalog rows, the wishes, the specimens (catches) and today's decisions and new wishes read
 * from the same fakes. Species `sp-<i>` is row `i`.
 */
function depsOf(
  wishes: InMemoryWishes,
  rows: readonly TaxonCardRow[],
  zones: Record<string, number> = {},
  specimens: InMemorySpecimens = new InMemorySpecimens(),
): StreamDependencies {
  const species = new SpeciesStub(
    rows.map((r, i) => ({ species: testSpecies(`sp-${i}`, { latinName: r.latinName }) })),
  );
  return {
    ownership: { specimens, species },
    tree: {
      tree: async () => rows,
      facts: async () =>
        rows.map((r) => ({
          latinName: r.latinName,
          germanName: null,
          difficulty: 2,
          lightZone: zones[r.latinName] ?? 3,
        })),
      appRarity: async () => ({ participants: 0, owners: new Map() }),
    },
    wishes,
    clock: () => CLOCK,
    decisions: {
      addedOn: async (userId, date) =>
        wishes.rows
          .filter(
            (r) =>
              r.userId === userId &&
              ((r.source === "discover" && r.decidedAt === date) || createdDays.get(r) === date),
          )
          .map((r) => r.name),
    },
  };
}

const names = (cards: readonly { species: string }[]) => cards.map((c) => c.species);

/** One page of the stream of "anna" today. */
const page = (deps: StreamDependencies, options: Partial<StreamOptions> = {}) =>
  suggestionStream(deps, "anna", TZ, { limit: 10, cursor: null, ...options });

/** Walks the stream page by page with `limit` cards until it ends; returns every species in order. */
async function walk(deps: StreamDependencies, limit = 10, zone?: number): Promise<string[]> {
  const out: string[] = [];
  let cursor: StreamCursor | null = null;
  for (let i = 0; i < 100; i++) {
    const next = await page(deps, zone === undefined ? { limit, cursor } : { limit, cursor, zone });
    out.push(...names(next.suggestions));
    if (next.nextCursor === null) return out;
    cursor = { day: TODAY, zone: zone ?? null, position: positionOf(next.nextCursor) };
  }
  throw new Error("the stream did not end");
}
const positionOf = (wire: string) => Number(wire.split(".").at(-1));

const today = (wishes: InMemoryWishes, name: string, decision: "yes" | "no", day = TODAY) =>
  wishes.create("anna", {
    name,
    nameKey: wishNameKey(name),
    german: null,
    targetZoneId: null,
    difficulty: null,
    reasoning: null,
    imageUrl: null,
    imageSource: null,
    license: null,
    source: "discover",
    decidedAt: day,
    status: decision === "yes" ? "wishlist" : "discarded",
    lastDecision: decision,
  });

describe("US-ENT-12 one continuous stack for the day", () => {
  it("US-ENT-12 hands out the first ten cards of a day as deck 1 of the deck mode", async () => {
    const wishes = new InMemoryWishes();
    const rows = rowsOf(13);
    const deck1 = await suggestions(depsOf(wishes, rows), "anna", TZ, { deck: 1 });
    const first = await page(depsOf(wishes, rows), { limit: DECK_SIZE });
    expect(names(first.suggestions)).toEqual(names(deck1.suggestions));
    expect(first.empty).toBeNull();
  });

  it("US-ENT-12 walks the blocks of ten in order, so the second block comes by its cursor", async () => {
    const wishes = new InMemoryWishes();
    const rows = rowsOf(25);
    const deps = depsOf(wishes, rows);
    const [d1, d2, d3] = await Promise.all(
      [1, 2, 3].map((deck) => suggestions(deps, "anna", TZ, { deck })),
    );
    const walked = await walk(deps, DECK_SIZE);
    expect(walked.slice(0, 25)).toEqual([
      ...names(d1?.suggestions ?? []),
      ...names(d2?.suggestions ?? []),
      ...names(d3?.suggestions ?? []),
    ]);
    const second = await page(deps, {
      cursor: { day: TODAY, zone: null, position: DECK_SIZE },
    });
    expect(names(second.suggestions)).toEqual(names(d2?.suggestions ?? []));
  });

  it("US-ENT-12 walks the order a second time, so a card kept for later (Später) comes back once", async () => {
    const wishes = new InMemoryWishes();
    const deps = depsOf(wishes, rowsOf(3));
    const d1 = await suggestions(deps, "anna", TZ, { deck: 1 });
    const once = names(d1.suggestions);
    expect(await walk(deps, DECK_SIZE)).toEqual([...once, ...once]);
  });

  it("US-ENT-12 ends honestly with stream_end after the second round while candidates are left", async () => {
    const wishes = new InMemoryWishes();
    const deps = depsOf(wishes, rowsOf(3));
    const end = await page(deps, { cursor: { day: TODAY, zone: null, position: 6 } });
    expect(end.suggestions).toEqual([]);
    expect(end.empty?.reason).toBe("stream_end");
    expect(end.empty?.text).toBe("Du hast alle passenden Arten gesehen.");
    expect(end.empty?.nextAction).not.toBe("");
    expect(end.nextCursor).toBeNull();
  });

  it("US-ENT-12 gives no empty follow-up page when the last page is exactly full", async () => {
    const wishes = new InMemoryWishes();
    const deps = depsOf(wishes, rowsOf(3));
    const last = await page(deps, { limit: 6 });
    expect(last.suggestions).toHaveLength(6);
    expect(last.empty).toBeNull();
    expect(last.nextCursor).toBeNull();
  });

  it("US-ENT-12 skips a species decided today, keeps its place in the order and brings it back on undo", async () => {
    const wishes = new InMemoryWishes();
    const rows = rowsOf(3);
    const deps = depsOf(wishes, rows);
    const [first] = names((await page(deps, { limit: 1 })).suggestions);
    expect(first).toBeDefined();
    if (first === undefined) return;
    const decided = await today(wishes, first, "yes");
    expect(decided).not.toBe("name_taken");
    const rest = names((await page(deps, { limit: 6 })).suggestions);
    expect(rest).not.toContain(first);
    // Undo: the wish is taken back, the card stands at its place again.
    wishes.rows.splice(
      wishes.rows.findIndex((r) => r.name === first),
      1,
    );
    expect(await walk(deps, DECK_SIZE)).toEqual(
      await walk(depsOf(new InMemoryWishes(), rows), DECK_SIZE),
    );
  });

  it("US-ENT-12 keeps today's decisions out of the order, so the order of the day does not move on decide", async () => {
    const wishes = new InMemoryWishes();
    const rows = rowsOf(6);
    const before = await walk(depsOf(wishes, rows), DECK_SIZE);
    const decidedLater = before[1];
    if (decidedLater === undefined) throw new Error("the stream has a second card");
    await today(wishes, decidedLater, "no");
    // The decided species leaves the stream where it stands (both rounds); every other card keeps its place.
    expect(await walk(depsOf(wishes, rows), DECK_SIZE)).toEqual(
      before.filter((s) => s !== decidedLater),
    );
  });

  it("US-ENT-12 starts at the beginning when the cursor belongs to another day or another zone", async () => {
    const wishes = new InMemoryWishes();
    const deps = depsOf(wishes, rowsOf(5));
    const fromStart = names((await page(deps, { limit: 3 })).suggestions);
    const byDay = await page(deps, {
      limit: 3,
      cursor: { day: "2026-12-22", zone: null, position: 2 },
    });
    // The cursor of a zone filter does not apply to a request without that zone.
    const byZone = await page(deps, { limit: 3, cursor: { day: TODAY, zone: 3, position: 2 } });
    expect(names(byDay.suggestions)).toEqual(fromStart);
    expect(names(byZone.suggestions)).toEqual(fromStart);
    expect(encodeCursor({ day: TODAY, zone: 3, position: 2 })).toBe(`${TODAY}.3.2`);
  });

  it("US-ENT-12 says why the stream is empty: no catalog, or every candidate decided", async () => {
    const empty = await page(depsOf(new InMemoryWishes(), []));
    expect(empty.empty?.reason).toBe("catalog_empty");
    expect(empty.nextCursor).toBeNull();

    const wishes = new InMemoryWishes();
    const rows = rowsOf(2);
    for (const r of rows) await today(wishes, r.latinName, "no", "2026-12-01");
    const decided = await page(depsOf(wishes, rows));
    expect(decided.empty?.reason).toBe("all_decided");
    expect(decided.nextCursor).toBeNull();
  });

  it("US-ENT-12 filters by light zone and says how many candidates the zone has", async () => {
    const wishes = new InMemoryWishes();
    const rows = rowsOf(4);
    const zones = { [nameOf(0)]: 3, [nameOf(1)]: 3, [nameOf(2)]: 4, [nameOf(3)]: 4 };
    const deps = depsOf(wishes, rows, zones);
    const zoned = await page(deps, { zone: 3 });
    expect(zoned.suggestions.every((s) => s.lightZone === 3)).toBe(true);
    expect(zoned.zoneFilter).toMatchObject({ zone: 3, available: 2 });
    const none = await page(deps, { zone: 2 });
    expect(none.suggestions).toEqual([]);
    expect(none.empty?.reason).toBe("zone_catalog_empty");
  });

  it("US-ENT-12 lets discover.decide accept a card of a later block and a card of the second round", async () => {
    const wishes = new InMemoryWishes({ anna: ["z2"] });
    const rows = rowsOf(25);
    const deps = depsOf(wishes, rows);
    const walked = await walk(deps, DECK_SIZE);
    const later = walked[DECK_SIZE];
    const secondRound = walked[25];
    expect(later).toBeDefined();
    expect(secondRound).toBeDefined();
    const decide = (species: string | undefined) =>
      execute(
        discoverDecide({ ...deps, wishes, clock: () => CLOCK }),
        { idempotency: new InMemoryIdempotencyStore() },
        {
          context: { userId: "anna" },
          input: { species, decision: "yes", timeZone: TZ },
          idempotencyKey: `k-${species}`,
        },
      );
    expect(await decide(later)).toEqual({ ok: true, value: { decision: "yes", saved: true } });
    expect(await decide(secondRound)).toEqual({
      ok: true,
      value: { decision: "yes", saved: true },
    });
  });
});

/** A plant wish of today from the manual form: source `manual`, created today (the order of the day leaves it out). */
const manualToday = async (wishes: InMemoryWishes, name: string) => {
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
    source: "manual",
    status: "wishlist",
  });
  const row = wishes.rows.at(-1);
  if (row) createdDays.set(row, TODAY);
};

/** A catch of today: a specimen of the account caught on today's day (the catch date rule of US-POK-07). */
const catchToday = async (
  specimens: InMemorySpecimens,
  rows: readonly TaxonCardRow[],
  name: string,
) => {
  const r = await specimens.create("anna", {
    speciesId: `sp-${rows.findIndex((x) => x.latinName === name)}`,
    name: `Pflanze ${name}`,
    marker: null,
    locationId: null,
    caughtAt: TODAY,
  });
  if (typeof r === "string") throw new Error(r);
};

/** The stream from `from` to its end, page by page with ten cards; returns every species in order. */
async function walkFrom(deps: StreamDependencies, from: StreamCursor): Promise<string[]> {
  const out: string[] = [];
  let cursor: StreamCursor | null = from;
  for (let i = 0; i < 100; i++) {
    const next = await page(deps, { limit: 10, cursor });
    out.push(...names(next.suggestions));
    if (next.nextCursor === null) return out;
    cursor = { day: TODAY, zone: null, position: positionOf(next.nextCursor) };
  }
  throw new Error("the stream did not end");
}

describe("US-ENT-12 the order of the day keeps its place when a wish or a catch of today changes a card", () => {
  it("US-ENT-12 a manual wish and a catch of today, for a seen and for an unseen species, skip nothing and repeat nothing on the next page", async () => {
    const wishes = new InMemoryWishes();
    const specimens = new InMemorySpecimens();
    const rows = rowsOf(25);
    const deps = depsOf(wishes, rows, {}, specimens);
    const orig = await walk(deps, 10);
    const first = await page(deps, { limit: 3 });
    const seen = names(first.suggestions);
    expect(seen).toEqual(orig.slice(0, 3));
    if (first.nextCursor === null) throw new Error("the first page has no next cursor");
    const cursor: StreamCursor = { day: TODAY, zone: null, position: positionOf(first.nextCursor) };
    const [seenWish, seenCatch] = seen as [string, string, string];
    const fresh = orig.slice(3).filter((s) => !seen.includes(s));
    const [unseenWish, unseenCatch] = fresh as [string, string, ...string[]];

    await manualToday(wishes, seenWish);
    await catchToday(specimens, rows, seenCatch);
    await manualToday(wishes, unseenWish);
    await catchToday(specimens, rows, unseenCatch);

    const changed = new Set([seenWish, seenCatch, unseenWish, unseenCatch]);
    const after = await walkFrom(deps, cursor);
    expect(after).toEqual(orig.slice(3).filter((s) => !changed.has(s)));
  });

  it("US-ENT-12 a manual wish of another account today does not move the cards of this account", async () => {
    const wishes = new InMemoryWishes();
    const rows = rowsOf(25);
    const deps = depsOf(wishes, rows);
    const orig = await walk(deps, 10);
    await wishes.create("ben", {
      name: nameOf(3),
      nameKey: wishNameKey(nameOf(3)),
      german: null,
      targetZoneId: null,
      difficulty: null,
      reasoning: null,
      imageUrl: null,
      imageSource: null,
      license: null,
      source: "manual",
      status: "wishlist",
    });
    const row = wishes.rows.at(-1);
    if (row) createdDays.set(row, TODAY);
    expect(await walk(deps, 10)).toEqual(orig);
  });
});
