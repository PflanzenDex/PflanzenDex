import { beforeEach, describe, expect, it, vi } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { SpecimenStub, InMemoryMeasurements } from "../../shared/test-helpers";
import type { MeasurementRow } from "../types";
import { measurementRestore } from "./restore";

const E1 = "00000000-0000-4000-8000-000000000001";
const E2 = "00000000-0000-4000-8000-000000000002";
const E3 = "00000000-0000-4000-8000-000000000003";
const UNKNOWN = "00000000-0000-4000-8000-0000000000ee";
const anna = { userId: "anna" };
const ben = { userId: "ben" };
const PHOTO = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d.webp";
/** 2026-10-02 23:30 UTC is 2026-10-03 in Berlin. */
const NOW = new Date("2026-10-02T23:30:00Z");

const ownership = { anna: [E1, E3], ben: [E2] };

let measurements: InMemoryMeasurements;
let idem: InMemoryIdempotencyStore;
let counter = 0;
/** The row as it was before the deletion: the snapshot the client sends back. */
let SNAPSHOT: MeasurementRow;

const operation = (archived: readonly string[] = []) =>
  measurementRestore({
    measurements,
    specimens: new SpecimenStub(ownership, archived),
    clock: () => NOW,
  });

const restore = (
  input: unknown,
  context = anna,
  key = `key-${++counter}`,
  archived: readonly string[] = [],
) => execute(operation(archived), { idempotency: idem }, { context, input, idempotencyKey: key });

const body = (extra: Record<string, unknown> = {}) => ({
  ...SNAPSHOT,
  timeZone: "Europe/Berlin",
  ...extra,
});

beforeEach(async () => {
  measurements = new InMemoryMeasurements(ownership);
  idem = new InMemoryIdempotencyStore();
  const row = await measurements.create("anna", {
    specimenId: E1,
    date: "2026-10-01",
    value: 10,
    quality: "etiolated",
    note: "Im Fenster",
    ratedBy: "ai_adopted",
  });
  if (row === "specimen_unknown") throw new Error("seed");
  await measurements.setPhoto("anna", row.id, PHOTO);
  const removed = await measurements.remove("anna", row.id);
  if (!removed) throw new Error("seed");
  SNAPSHOT = removed;
});

describe("US-WAC-08 measurement.restore writes the snapshot again", () => {
  it("US-WAC-08 writes the row back with its id and values", async () => {
    const r = await restore(body());
    expect(r).toEqual({ ok: true, value: SNAPSHOT });
    expect(await measurements.get("anna", SNAPSHOT.id)).toEqual(SNAPSHOT);
  });

  it("US-WAC-08 the restored measurement has its photo name again", async () => {
    const r = await restore(body());
    expect(r.ok && r.value.photo).toBe(PHOTO);
    expect(measurements.rows[0]?.photo).toBe(PHOTO);
  });

  it("US-WAC-08 a second restore of the same id gives measurement.exists and writes nothing", async () => {
    await restore(body());
    const again = await restore(body());
    expect(!again.ok && again.error.code).toBe("measurement.exists");
    expect(measurements.rows).toHaveLength(1);
  });

  it("US-WAC-08 a same-day restore is accepted: a day may hold several measurements (FR-WAC-07)", async () => {
    const other = await measurements.create("anna", {
      specimenId: E1,
      date: "2026-10-01",
      value: 11,
      quality: "healthy",
      note: null,
      ratedBy: "keeper",
    });
    if (other === "specimen_unknown") throw new Error("seed");
    const r = await restore(body());
    expect(r.ok).toBe(true);
    expect(measurements.rows).toHaveLength(2);
  });

  it("US-WAC-08 a restore dated today in the user's time zone is accepted", async () => {
    const r = await restore(body({ date: "2026-10-03" }));
    expect(r.ok).toBe(true);
  });
});

describe("US-WAC-08 measurement.restore refusals", () => {
  it("US-WAC-08 an id of another account gives measurement.exists and shows nothing of that row", async () => {
    await restore(body());
    const r = await restore(body({ specimenId: E2 }), ben);
    expect(!r.ok && r.error.code).toBe("measurement.exists");
    expect(measurements.rows).toHaveLength(1);
    expect(measurements.rows[0]?.specimenId).toBe(E1);
  });

  it("US-WAC-08 a specimen of another account or an unknown one gives specimen.not_found and writes nothing", async () => {
    const foreign = await restore(body(), ben);
    const unknown = await restore(body({ specimenId: UNKNOWN }));
    expect(!foreign.ok && foreign.error.code).toBe("specimen.not_found");
    expect(!unknown.ok && unknown.error.code).toBe("specimen.not_found");
    expect(measurements.rows).toHaveLength(0);
  });

  it("US-WAC-08 an archived specimen refuses the restore with specimen.archived", async () => {
    const r = await restore(body(), anna, "archived-key", [E1]);
    expect(!r.ok && r.error.code).toBe("specimen.archived");
    expect(measurements.rows).toHaveLength(0);
  });

  it("US-WAC-08 a date in the future is refused with input.invalid and nothing is written", async () => {
    const r = await restore(body({ date: "2026-10-04" }));
    expect(!r.ok && r.error.code).toBe("input.invalid");
    expect(measurements.rows).toHaveLength(0);
  });

  it("US-WAC-08 a call without an Idempotency-Key writes nothing", async () => {
    const r = await execute(
      operation(),
      { idempotency: idem },
      { context: anna, input: body(), idempotencyKey: undefined },
    );
    expect(!r.ok && r.error.code).toBe("idempotency.key_missing");
    expect(measurements.rows).toHaveLength(0);
  });

  it.each([
    ["a value below zero", { value: -0.5 }],
    ["a value off the 0.5 grid", { value: 12.3 }],
    ["a value above the limit", { value: 10001 }],
    ["a quality outside the choices", { quality: "wilted" }],
    ["a rater outside the choices", { ratedBy: "robot" }],
    ["a photo name with a path", { photo: "../x.webp" }],
    ["a photo of another format", { photo: "a.png" }],
    ["an empty note", { note: "" }],
    ["an id that is not a UUID", { id: "m1" }],
    ["a date that does not exist", { date: "2026-02-30" }],
    ["a missing time zone", { timeZone: undefined }],
  ])(
    "US-WAC-08 refuses a snapshot with %s with input.invalid and writes nothing",
    async (_, extra) => {
      const r = await restore(body(extra));
      expect(!r.ok && r.error.code).toBe("input.invalid");
      expect(measurements.rows).toHaveLength(0);
    },
  );
});

describe("US-WAC-08 measurement.restore idempotency", () => {
  it("US-WAC-08 the same key with the same body restores once and answers the saved row", async () => {
    const spy = vi.spyOn(measurements, "restore");
    const first = await restore(body(), anna, "same-key");
    const again = await restore(body(), anna, "same-key");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(again).toEqual(first);
  });
});
