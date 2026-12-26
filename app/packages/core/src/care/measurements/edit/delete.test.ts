import { beforeEach, describe, expect, it, vi } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { InMemoryJobQueue } from "../../../jobs/test-helpers";
import { SpecimenStub, InMemoryMeasurements } from "../../shared/test-helpers";
import { measurementDelete } from "./delete";
import { MEASUREMENT_PURGE_AFTER_MS, MEASUREMENT_PURGE_JOB } from "./purge";

const E1 = "00000000-0000-4000-8000-000000000001";
const E2 = "00000000-0000-4000-8000-000000000002";
const E3 = "00000000-0000-4000-8000-000000000003";
const anna = { userId: "anna" };
const ben = { userId: "ben" };
const PHOTO = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d.webp";
/** 2026-10-02 23:30 UTC is 2026-10-03 in Berlin. */
const NOW = new Date("2026-10-02T23:30:00Z");

const ownership = { anna: [E1, E3], ben: [E2] };

let measurements: InMemoryMeasurements;
let queue: InMemoryJobQueue;
let idem: InMemoryIdempotencyStore;
let counter = 0;
let MEASURED = "";

const operation = (archived: readonly string[] = []) =>
  measurementDelete({
    measurements,
    specimens: new SpecimenStub(ownership, archived),
    queue,
    clock: () => NOW,
  });

const remove = (
  input: unknown,
  context = anna,
  key = `key-${++counter}`,
  archived: readonly string[] = [],
) => execute(operation(archived), { idempotency: idem }, { context, input, idempotencyKey: key });

const target = (extra: Record<string, unknown> = {}) => ({
  specimenId: E1,
  measurementId: MEASURED,
  ...extra,
});

beforeEach(async () => {
  measurements = new InMemoryMeasurements(ownership);
  queue = new InMemoryJobQueue();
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
  MEASURED = row.id;
});

describe("US-WAC-08 measurement.delete returns the snapshot", () => {
  it("US-WAC-08 removes the measurement and returns the row it had", async () => {
    const r = await remove(target());
    expect(r).toEqual({
      ok: true,
      value: {
        id: MEASURED,
        specimenId: E1,
        date: "2026-10-01",
        value: 10,
        quality: "etiolated",
        note: "Im Fenster",
        ratedBy: "ai_adopted",
        photo: PHOTO,
      },
    });
    expect(measurements.rows).toHaveLength(0);
  });

  it("US-WAC-08 keeps the photo name in the snapshot; the operation does not touch the photo object", async () => {
    const r = await remove(target());
    expect(r.ok && r.value.photo).toBe(PHOTO);
  });

  it("US-WAC-08 keeps the deleted row with its photo name and the time of the deletion until the purge", async () => {
    await remove(target());
    expect(measurements.deleted).toEqual([
      expect.objectContaining({
        userId: "anna",
        deletedAt: NOW,
        row: expect.objectContaining({ id: MEASURED, photo: PHOTO }),
      }),
    ]);
  });

  it("US-WAC-08 orders the purge of the deleted row after the undo window", async () => {
    await remove(target());
    const notYet = await queue.claim("w", NOW, 1000);
    expect(notYet).toBeNull();
    const due = await queue.claim("w", new Date(NOW.getTime() + MEASUREMENT_PURGE_AFTER_MS), 1000);
    expect(due).toMatchObject({
      type: MEASUREMENT_PURGE_JOB,
      runAt: new Date(NOW.getTime() + MEASUREMENT_PURGE_AFTER_MS),
      payload: { accountId: "anna", measurementId: MEASURED, deletedAt: NOW.toISOString() },
    });
  });

  it("US-WAC-08 orders the purge before the row is removed, so a removed row always has its purge", async () => {
    const enqueue = vi.spyOn(queue, "enqueue");
    const remove$ = vi.spyOn(measurements, "remove");
    await remove(target());
    expect(enqueue.mock.invocationCallOrder[0]).toBeLessThan(
      remove$.mock.invocationCallOrder[0] ?? 0,
    );
  });
});

describe("US-WAC-08 measurement.delete refusals", () => {
  it("US-WAC-08 a foreign measurement and an unknown one give the same measurement.not_found and remove nothing", async () => {
    const foreign = await remove(target({ specimenId: E2 }), ben);
    const unknown = await remove(target({ measurementId: "00000000-0000-4000-8000-0000000000ff" }));
    expect(!foreign.ok && foreign.error.code).toBe("measurement.not_found");
    expect(!unknown.ok && unknown.error.code).toBe("measurement.not_found");
    expect(measurements.rows).toHaveLength(1);
    expect(measurements.deleted).toHaveLength(0);
    expect(await queue.counts()).toMatchObject({ queued: 0 });
  });

  it("US-WAC-08 a measurement of another specimen of the same account is not found", async () => {
    const r = await remove(target({ specimenId: E3 }));
    expect(!r.ok && r.error.code).toBe("measurement.not_found");
    expect(measurements.rows).toHaveLength(1);
  });

  it("US-WAC-08 an archived specimen refuses the deletion with specimen.archived and removes nothing", async () => {
    const r = await remove(target(), anna, "archived-key", [E1]);
    expect(!r.ok && r.error.code).toBe("specimen.archived");
    expect(measurements.rows).toHaveLength(1);
    expect(await queue.counts()).toMatchObject({ queued: 0 });
  });

  it("US-WAC-08 a call without an Idempotency-Key is refused before anything is removed", async () => {
    const r = await execute(
      operation(),
      { idempotency: idem },
      { context: anna, input: target(), idempotencyKey: undefined },
    );
    expect(!r.ok && r.error.code).toBe("idempotency.key_missing");
    expect(measurements.rows).toHaveLength(1);
  });

  it("US-WAC-08 a second deletion with a new key finds nothing: measurement.not_found", async () => {
    await remove(target());
    const r = await remove(target());
    expect(!r.ok && r.error.code).toBe("measurement.not_found");
  });
});

describe("US-WAC-08 measurement.delete idempotency", () => {
  it("US-WAC-08 the same key with the same body removes once and answers the saved snapshot", async () => {
    const spy = vi.spyOn(measurements, "remove");
    const first = await remove(target(), anna, "same-key");
    const again = await remove(target(), anna, "same-key");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(again).toEqual(first);
  });
});
