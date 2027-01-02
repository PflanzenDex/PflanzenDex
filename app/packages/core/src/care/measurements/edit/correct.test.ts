import { beforeEach, describe, expect, it, vi } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { measurementView } from "../../index";
import { SpecimenStub, InMemoryMeasurements, speciesStub } from "../../shared/test-helpers";
import { measurementCorrect, measurementCorrectCheck } from "./correct";

const E1 = "00000000-0000-4000-8000-000000000001";
const E2 = "00000000-0000-4000-8000-000000000002";
const E3 = "00000000-0000-4000-8000-000000000003";
const anna = { userId: "anna" };
const ben = { userId: "ben" };
// 2026-10-02 23:30 UTC: already 3 October in Berlin, still 2 October in New York (NFR-08).
const NOW = new Date("2026-10-02T23:30:00Z");

let measurements: InMemoryMeasurements;
let idem: InMemoryIdempotencyStore;
let counter = 0;

const ownership = { anna: [E1, E3], ben: [E2] };

const correct = (
  input: unknown,
  context = anna,
  key: string | undefined = `k${++counter}`,
  archived: readonly string[] = [],
) =>
  execute(
    measurementCorrect({
      measurements,
      specimens: new SpecimenStub(ownership, archived),
      clock: () => NOW,
    }),
    { idempotency: idem },
    { context, input, idempotencyKey: key },
  );

const edit = (extra: Record<string, unknown> = {}) => ({
  specimenId: E1,
  measurementId: MEASURED,
  timeZone: "Europe/Berlin",
  date: "2026-09-28",
  value: 11.5,
  ...extra,
});

// A measurement of Anna with a note, a rating and a photo, so that the correction must leave them alone.
let MEASURED = "";
const seed = async (
  extra: Partial<{ specimenId: string; date: string; value: number }> = {},
): Promise<string> => {
  const row = await measurements.create("anna", {
    specimenId: E1,
    date: "2026-10-01",
    value: 10,
    quality: "etiolated",
    note: "Im Fenster",
    ratedBy: "ai_adopted",
    ...extra,
  });
  if (row === "specimen_unknown") throw new Error("seed");
  await measurements.setPhoto("anna", row.id, "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d.webp");
  return row.id;
};

beforeEach(async () => {
  measurements = new InMemoryMeasurements(ownership);
  idem = new InMemoryIdempotencyStore();
  MEASURED = await seed();
});

describe("US-WAC-08 measurement.correct: value and date", () => {
  it("changes value and date of the measurement and keeps its id", async () => {
    const r = await correct(edit());
    expect(r).toMatchObject({
      ok: true,
      value: { id: MEASURED, specimenId: E1, date: "2026-09-28", value: 11.5 },
    });
    expect(measurements.rows).toHaveLength(1);
    expect(measurements.rows[0]).toMatchObject({ id: MEASURED, date: "2026-09-28", value: 11.5 });
  });

  it("keeps quality, note, photo and who rated the measurement", async () => {
    const before = measurements.rows[0];
    await correct(edit());
    const after = measurements.rows[0];
    expect(after).toMatchObject({
      quality: before?.quality,
      note: "Im Fenster",
      photo: before?.photo,
      ratedBy: "ai_adopted",
    });
  });

  it("validates value and date exactly as measurement.record does and writes nothing on a refusal", async () => {
    const snapshot = JSON.stringify(measurements.rows);
    for (const value of [-0.5, 10000.5, 12.3, 10001, Number.NaN, "12", null, undefined]) {
      const r = await correct(edit({ value }));
      expect(!r.ok && r.error.code, `value ${String(value)}`).toBe("input.invalid");
    }
    for (const date of ["", null, undefined, "2026-02-30", "2026-13-01", "03.10.2026"]) {
      const r = await correct(edit({ date }));
      expect(!r.ok && r.error.code, `date ${String(date)}`).toBe("input.invalid");
    }
    expect(JSON.stringify(measurements.rows)).toBe(snapshot);
  });

  it("refuses a date after today in the keeper's time zone, accepts today", async () => {
    // 2026-10-03 is today in Berlin (NFR-08): the day after is refused.
    expect(await correct(edit({ date: "2026-10-04" }))).toMatchObject({
      ok: false,
      error: { code: "input.invalid" },
    });
    expect(await correct(edit({ date: "2026-10-03" }))).toMatchObject({ ok: true });
  });

  it("accepts a corrected date that falls on a day with another measurement of the same specimen", async () => {
    const other = await seed({ date: "2026-09-28", value: 9 });
    const r = await correct(edit({ measurementId: MEASURED }));
    expect(r).toMatchObject({ ok: true, value: { date: "2026-09-28" } });
    expect(measurements.rows.map((z) => z.id)).toContain(other);
  });

  it("the two measurements of a day that was corrected onto yield no rate (FR-WAC-07, US-WAC-03)", async () => {
    await seed({ date: "2026-06-01", value: 4 });
    const same = await seed({ date: "2026-06-01", value: 4 });
    expect(same).not.toBe(MEASURED);
    await correct(edit({ measurementId: MEASURED, date: "2026-06-01" }));
    const view = await measurementView(
      {
        measurements,
        specimens: new SpecimenStub(ownership),
        species: speciesStub("rosette_diameter"),
      },
      "anna",
      E1,
    );
    expect(view?.growth.ratePerYear).toBeNull();
  });
});

describe("US-WAC-08 measurement.correct: access and refusals", () => {
  it("a foreign measurement and an unknown one give the same measurement.not_found and change nothing", async () => {
    const snapshot = JSON.stringify(measurements.rows);
    const foreign = await correct(edit({ specimenId: E2 }), ben);
    const unknown = await correct(
      edit({ measurementId: "00000000-0000-4000-8000-0000000000ff" }),
      anna,
    );
    expect(!foreign.ok && foreign.error.code).toBe("measurement.not_found");
    expect(!unknown.ok && unknown.error.code).toBe("measurement.not_found");
    expect(JSON.stringify(measurements.rows)).toBe(snapshot);
  });

  it("a measurement of another specimen of the same account is not found", async () => {
    const r = await correct(edit({ specimenId: E3 }));
    expect(!r.ok && r.error.code).toBe("measurement.not_found");
    expect(measurements.rows[0]?.date).toBe("2026-10-01");
  });

  it("an archived specimen refuses the correction with specimen.archived and changes nothing", async () => {
    const r = await correct(edit(), anna, undefined, [E1]);
    expect(!r.ok && r.error.code).toBe("specimen.archived");
    expect(measurements.rows[0]?.value).toBe(10);
  });

  it("US-WAC-08 without an Idempotency-Key nothing is written", async () => {
    const r = await execute(
      measurementCorrect({
        measurements,
        specimens: new SpecimenStub(ownership),
        clock: () => NOW,
      }),
      { idempotency: idem },
      { context: anna, input: edit(), idempotencyKey: undefined },
    );
    expect(!r.ok && r.error.code).toBe("idempotency.key_missing");
    expect(measurements.rows[0]?.value).toBe(10);
  });

  it("the same key with the same body writes once; the answer is the saved row", async () => {
    const spy = vi.spyOn(measurements, "correct");
    const first = await correct(edit(), anna, "same-key");
    const again = await correct(edit(), anna, "same-key");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(again).toEqual(first);
  });
});

describe("US-KI-14 what a correction would refuse, asked before a draft is stored", () => {
  it.each([
    ["a correction it takes", {}, [], "ok"],
    ["a day after today", { date: "2026-10-04" }, [], "input.invalid"],
    ["a value off the grid", { value: 1.3 }, [], "input.invalid"],
    ["another specimen's measurement", { specimenId: E3 }, [], "measurement.not_found"],
    ["a plant in the archive", {}, [E1], "specimen.archived"],
  ])("US-KI-14 %s, and nothing is written", async (_what, extra, archived, code) => {
    MEASURED = await seed();
    const before = measurements.rows.map((m) => ({ ...m }));
    const specimens = new SpecimenStub(ownership, archived);
    const check = measurementCorrectCheck({ measurements, specimens, clock: () => NOW });
    const r = await check("anna", edit(extra));
    expect(r.ok ? "ok" : r.error.code).toBe(code);
    expect(measurements.rows).toEqual(before);
  });
});

describe("US-WAC-08 measurement.correct: growth from the corrected series", () => {
  it("rate and trend come from the corrected series with the one derivation growthRate", async () => {
    await seed({ date: "2026-06-01", value: 4 });
    const specimens = new SpecimenStub(ownership);
    const species = speciesStub("rosette_diameter");
    const view = () => measurementView({ measurements, specimens, species }, "anna", E1);
    const before = await view();
    await correct(edit({ value: 30, date: "2026-10-01" }));
    const after = await view();
    expect(after?.last?.value).toBe(30);
    expect(after?.growth.ratePerYear).not.toBe(before?.growth.ratePerYear);
    expect(after?.growth.ratePerYear).toBeGreaterThan(0);
  });
});
