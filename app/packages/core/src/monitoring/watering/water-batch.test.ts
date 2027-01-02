import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../kernel";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import type { SpecimenRow } from "../../collection";
import { InMemoryWatering } from "../test-helpers";
import { monitoringWaterBatch } from "./water-batch";
import { MAX_WATERED } from "./watering";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** The 12 plants of the shelf "Regal 2" of the story. */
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
let watering: InMemoryWatering;
let counter = 0;
/** The accounts that switched the batch actions off. */
const off = new Set<string>();
const keeperOff = async (userId: string) => off.has(userId);

const water = (specimenIds: string[], extra: object = {}, key = `w${++counter}`) =>
  execute(
    monitoringWaterBatch({ specimens, watering, clock, keeperOff }),
    { idempotency },
    {
      context: { userId: "anna" },
      input: { specimenIds, timeZone: "Europe/Berlin", ...extra },
      idempotencyKey: key,
    },
  );

const value = (r: Awaited<ReturnType<typeof water>>) => {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};

beforeEach(() => {
  idempotency = new InMemoryIdempotencyStore();
  watering = new InMemoryWatering();
  counter = 0;
  off.clear();
});

describe("US-BES-20 'Gegossen' for several plants (monitoring.water_batch)", () => {
  it("US-BES-20 each of the 12 plants on one shelf gets a watering entry with the keeper's local date", async () => {
    const r = value(await water(SHELF));
    expect(r).toMatchObject({ date: "2026-10-11", refused: [] });
    expect(r.specimens).toEqual(SHELF);
    expect(r.createdSpecimenIds).toEqual(SHELF);
    expect([...watering.entries].sort()).toEqual(SHELF.map((s) => `anna|${s}|2026-10-11`).sort());
  });

  it("US-BES-20 P-10 a plant that cannot be saved is named, and the others are saved", async () => {
    const r = value(await water([...SHELF.slice(0, 2), ARCHIVED, UNKNOWN]));
    expect(r.specimens).toEqual(SHELF.slice(0, 2));
    expect(r.refused).toEqual([
      { specimenId: ARCHIVED, code: "specimen.archived" },
      { specimenId: UNKNOWN, code: "specimen.not_found" },
    ]);
    expect(watering.entries.size).toBe(2);
  });

  it("US-BES-20 P-04 a plant of another account is refused exactly like an unknown one and gets no entry", async () => {
    const r = value(await water([FIRST, FOREIGN, UNKNOWN]));
    expect(r.refused).toEqual([
      { specimenId: FOREIGN, code: "specimen.not_found" },
      { specimenId: UNKNOWN, code: "specimen.not_found" },
    ]);
    expect([...watering.entries]).toEqual([`anna|${SHELF[0]}|2026-10-11`]);
  });

  it("US-BES-20 when every plant is refused nothing is written and each one is named", async () => {
    const r = value(await water([ARCHIVED, UNKNOWN]));
    expect(r.specimens).toEqual([]);
    expect(r.refused).toHaveLength(2);
    expect(watering.entries.size).toBe(0);
  });

  it("US-BES-20 US-QS-32 a plant already watered that day is saved but not counted as new", async () => {
    watering.entries.add(`anna|${SHELF[0]}|2026-10-11`);
    const r = value(await water(SHELF.slice(0, 3)));
    expect(r.specimens).toEqual(SHELF.slice(0, 3));
    expect(r.createdSpecimenIds).toEqual(SHELF.slice(1, 3));
  });

  it("US-BES-20 US-QS-03 the same request repeated gives the same answer and writes nothing new", async () => {
    const first = value(await water(SHELF, {}, "same"));
    const again = value(await water(SHELF, {}, "same"));
    expect(again).toEqual(first);
    expect(value(await water(SHELF)).createdSpecimenIds).toEqual([]);
    expect(watering.entries.size).toBe(12);
  });

  it("US-BES-20 more than 100 plants are refused as a whole and nothing is written", async () => {
    const many = Array.from({ length: MAX_WATERED + 1 }, (_, i) => id(1000 + i));
    const r = await water(many);
    expect(r).toMatchObject({ ok: false, error: { code: "input.invalid" } });
    expect(watering.entries.size).toBe(0);
  });

  it("US-BES-20 P-12 with the switch off nothing is written; another account's switch changes nothing", async () => {
    off.add("anna");
    expect(await water(SHELF)).toMatchObject({
      ok: false,
      error: { code: "onboarding.keeper_off", data: { id: "batch_actions" } },
    });
    expect(watering.entries.size).toBe(0);
    off.clear();
    off.add("bert");
    expect(value(await water(SHELF)).createdSpecimenIds).toEqual(SHELF);
  });

  it("US-BES-20 NFR-08 a day after the keeper's today is refused, a queued earlier day is kept", async () => {
    expect(await water(SHELF, { date: "2026-10-12" })).toMatchObject({
      ok: false,
      error: { code: "input.invalid" },
    });
    expect(value(await water([FIRST], { date: "2026-10-02" })).date).toBe("2026-10-02");
  });
});
