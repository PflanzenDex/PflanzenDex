import { beforeEach, describe, expect, it } from "vitest";
import { execute, type Operation } from "../../kernel";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import type { SpecimenRow } from "../../collection";
import { InMemoryFertilizing } from "../test-helpers";
import { monitoringFertilizeBatch } from "./fertilize-batch";
import { monitoringUnfertilize } from "./unfertilize";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SHELF = Array.from({ length: 12 }, (_, i) => id(i + 1));
const FIRST = id(1);
const ARCHIVED = id(90);
const FOREIGN = id(91);
const UNKNOWN = id(92);
// 2026-10-10 23:30 UTC is already 11 October in Berlin (NFR-08).
const clock = () => new Date("2026-10-10T23:30:00Z");

const row = (specimenId: string, status: SpecimenRow["status"]) =>
  ({ id: specimenId, status }) as SpecimenRow;
const specimens = {
  list: async (userId: string) =>
    userId === "anna"
      ? [...SHELF.map((s) => row(s, "plant")), row(ARCHIVED, "archived")]
      : [row(FOREIGN, "plant")],
};

let idempotency: InMemoryIdempotencyStore;
let fertilizing: InMemoryFertilizing;
let counter = 0;
/** Whether Anna switched the batch actions off. */
let off = false;
const keeperOff = async () => off;

const run = <I, O>(op: Operation<I, O>, input: unknown, userId: string | null = "anna") =>
  execute(op, { idempotency }, { context: { userId }, input, idempotencyKey: `k${++counter}` });
const fertilize = (specimenIds: string[], extra: object = {}) =>
  run(monitoringFertilizeBatch({ specimens, fertilizing, clock, keeperOff }), {
    specimenIds,
    timeZone: "Europe/Berlin",
    ...extra,
  });
const unfertilize = (specimenIds: string[], extra: object = {}, userId = "anna") =>
  run(
    monitoringUnfertilize({ specimens, fertilizing, clock, keeperOff }),
    { specimenIds, timeZone: "Europe/Berlin", ...extra },
    userId,
  );

const value = <T>(r: { ok: true; value: T } | { ok: false; error: { code: string } }): T => {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};

beforeEach(() => {
  idempotency = new InMemoryIdempotencyStore();
  fertilizing = new InMemoryFertilizing();
  counter = 0;
  off = false;
});

describe("US-BES-20 'Gedüngt' for several plants (monitoring.fertilize_batch)", () => {
  it("US-BES-20 each chosen plant gets its own entry with the keeper's local date", async () => {
    const r = value(await fertilize(SHELF));
    expect(r).toMatchObject({ date: "2026-10-11", refused: [] });
    expect(r.createdSpecimenIds).toEqual(SHELF);
    expect([...fertilizing.entries].sort()).toEqual(
      SHELF.map((s) => `anna|${s}|2026-10-11`).sort(),
    );
  });

  it("US-BES-20 P-10 P-04 archived, unknown and foreign plants are named, the others are saved", async () => {
    const r = value(await fertilize([FIRST, ARCHIVED, FOREIGN, UNKNOWN]));
    expect(r.specimens).toEqual([SHELF[0]]);
    expect(r.refused).toEqual([
      { specimenId: ARCHIVED, code: "specimen.archived" },
      { specimenId: FOREIGN, code: "specimen.not_found" },
      { specimenId: UNKNOWN, code: "specimen.not_found" },
    ]);
    expect(fertilizing.entries.size).toBe(1);
  });

  it("US-BES-20 a plant already fertilized that day is not counted as new", async () => {
    fertilizing.entries.add(`anna|${SHELF[0]}|2026-10-11`);
    const r = value(await fertilize(SHELF.slice(0, 2)));
    expect(r.createdSpecimenIds).toEqual([SHELF[1]]);
  });

  it("US-BES-20 US-MON-09 the day is today or at most 90 days back, never after today", async () => {
    for (const date of ["2026-10-12", "2026-07-01"])
      expect(await fertilize([FIRST], { date })).toMatchObject({
        ok: false,
        error: { code: "input.invalid" },
      });
    expect(value(await fertilize([FIRST], { date: "2026-10-02" })).date).toBe("2026-10-02");
    expect(fertilizing.entries.size).toBe(1);
  });
});

describe("US-BES-20 undo of 'Gedüngt' (monitoring.unfertilize)", () => {
  it("US-BES-20 removes the entries of the day that the save created, and no other one", async () => {
    fertilizing.entries.add(`anna|${SHELF[0]}|2026-10-11`);
    const saved = value(await fertilize(SHELF.slice(0, 3)));
    const undone = await unfertilize([...saved.createdSpecimenIds], { date: saved.date });
    expect(undone).toMatchObject({ ok: true, value: { removed: 2, date: "2026-10-11" } });
    expect([...fertilizing.entries]).toEqual([`anna|${SHELF[0]}|2026-10-11`]);
  });

  it("US-BES-20 takes today when no date is named, and yesterday when the write came before midnight", async () => {
    fertilizing.entries.add(`anna|${SHELF[0]}|2026-10-10`);
    fertilizing.entries.add(`anna|${SHELF[0]}|2026-10-11`);
    expect(value(await unfertilize([FIRST])).date).toBe("2026-10-11");
    expect(value(await unfertilize([FIRST], { date: "2026-10-10" })).removed).toBe(1);
    expect(fertilizing.entries.size).toBe(0);
  });

  it("US-BES-20 any other day is invalid input and removes nothing", async () => {
    fertilizing.entries.add(`anna|${SHELF[0]}|2026-10-02`);
    expect(await unfertilize([FIRST], { date: "2026-10-02" })).toMatchObject({
      ok: false,
      error: { code: "input.invalid" },
    });
    expect(fertilizing.entries.size).toBe(1);
  });

  it("US-BES-20 is idempotent: a repeat, or a plant without an entry, removes nothing", async () => {
    expect(value(await unfertilize([FIRST])).removed).toBe(0);
    expect(value(await unfertilize([FIRST])).removed).toBe(0);
  });

  it("US-BES-20 P-04 a foreign plant is refused like an unknown one and nothing of anyone is removed", async () => {
    fertilizing.entries.add(`ben|${FOREIGN}|2026-10-11`);
    for (const specimenId of [FOREIGN, UNKNOWN])
      expect(await unfertilize([specimenId])).toMatchObject({
        ok: false,
        error: { code: "specimen.not_found" },
      });
    expect(await unfertilize([ARCHIVED])).toMatchObject({
      ok: false,
      error: { code: "specimen.archived" },
    });
    expect(fertilizing.entries.size).toBe(1);
  });

  it("US-BES-20 P-12 with the switch off neither the batch nor its undo writes", async () => {
    fertilizing.entries.add(`anna|${SHELF[0]}|2026-10-11`);
    off = true;
    const refused = { ok: false, error: { code: "onboarding.keeper_off" } };
    expect(await fertilize(SHELF)).toMatchObject(refused);
    expect(await unfertilize([FIRST])).toMatchObject(refused);
    expect([...fertilizing.entries]).toEqual([`anna|${SHELF[0]}|2026-10-11`]);
  });

  it("US-BES-20 needs a signed-in account", async () => {
    const op = monitoringUnfertilize({ specimens, fertilizing, clock, keeperOff });
    const input = { specimenIds: [SHELF[0]], timeZone: "Europe/Berlin" };
    expect((await run(op, input, null)).ok).toBe(false);
  });
});
