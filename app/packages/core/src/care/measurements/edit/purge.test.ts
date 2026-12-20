import { describe, expect, it, vi, beforeEach } from "vitest";
import { appError, failed } from "../../../kernel";
import type { JobRow } from "../../../jobs";
import { InMemoryMeasurements, PhotoStorageStub } from "../../shared/test-helpers";
import type { MeasurementRow, RestoreValues } from "../types";
import { measurementPurgeJob, MEASUREMENT_PURGE_JOB, type PhotoRemoval } from "./purge";

const E1 = "00000000-0000-4000-8000-000000000001";
const PHOTO = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d.webp";
const DELETED_AT = new Date("2026-10-02T20:00:00Z");
const LATER = new Date("2026-10-02T21:00:00Z");
const ownership = { anna: [E1] };

let measurements: InMemoryMeasurements;
let photos: PhotoStorageStub;
let ID = "";
let VALUES: RestoreValues;

const jobFor = (payload: Record<string, unknown>) => ({ payload }) as unknown as JobRow;
const payloadOf = (deletedAt: Date, measurementId = ID, accountId = "anna") => ({
  accountId,
  measurementId,
  deletedAt: deletedAt.toISOString(),
});
const purge = (payload: Record<string, unknown>, store: PhotoRemoval = photos) =>
  measurementPurgeJob({ tombstones: measurements, photos: store })(jobFor(payload), LATER);

/** The values of the snapshot, as the client sends them back (the photo is not one of them). */
const valuesOf = (row: MeasurementRow): RestoreValues => {
  const { photo, ...values } = row;
  void photo;
  return values;
};

/** Restores the deleted row with the values of its snapshot, as `measurement.restore` does (the keeper's rating). */
const restoreDeleted = () => measurements.restore("anna", { ...VALUES, ratedBy: "keeper" });

const remove = async (deletedAt: Date) => {
  const removed = await measurements.remove("anna", ID, deletedAt);
  if (!removed) throw new Error("seed");
  return removed;
};

beforeEach(async () => {
  measurements = new InMemoryMeasurements(ownership);
  photos = new PhotoStorageStub();
  const row = await measurements.create("anna", {
    specimenId: E1,
    date: "2026-10-01",
    value: 10,
    quality: "healthy",
    note: null,
    ratedBy: "keeper",
  });
  if (row === "specimen_unknown") throw new Error("seed");
  await measurements.setPhoto("anna", row.id, PHOTO);
  photos.objects.add(`anna/${PHOTO}`);
  ID = row.id;
  VALUES = valuesOf(await remove(DELETED_AT));
});

describe("US-WAC-08 the purge job drops a deleted measurement for good", () => {
  it("US-WAC-08 the job type is the one the delete orders", () => {
    expect(MEASUREMENT_PURGE_JOB).toBe("measurement.deleted_purge");
  });

  it("US-WAC-08 the purge drops the deleted row and removes its photo object", async () => {
    await purge(payloadOf(DELETED_AT));
    expect(measurements.deleted).toHaveLength(0);
    expect(measurements.rows).toHaveLength(0);
    expect(photos.objects.has(`anna/${PHOTO}`)).toBe(false);
  });

  it("US-WAC-08 a restore after the purge gives measurement.not_found: the row is gone for good", async () => {
    await purge(payloadOf(DELETED_AT));
    expect(await restoreDeleted()).toBe("not_found");
  });

  it("US-WAC-08 a purge after the restore does nothing: the row and its photo stay", async () => {
    await restoreDeleted();
    await purge(payloadOf(DELETED_AT));
    expect(measurements.rows).toHaveLength(1);
    expect(photos.objects.has(`anna/${PHOTO}`)).toBe(true);
  });

  it("US-WAC-08 a purge of an earlier deletion does nothing: the newer deletion keeps its row and photo", async () => {
    await restoreDeleted();
    await remove(LATER);
    await purge(payloadOf(DELETED_AT));
    expect(measurements.deleted).toHaveLength(1);
    expect(photos.objects.has(`anna/${PHOTO}`)).toBe(true);
    await purge(payloadOf(LATER));
    expect(measurements.deleted).toHaveLength(0);
    expect(photos.objects.has(`anna/${PHOTO}`)).toBe(false);
  });

  it("US-WAC-08 a purge of another account's deleted row does nothing", async () => {
    await purge(payloadOf(DELETED_AT, ID, "ben"));
    expect(measurements.deleted).toHaveLength(1);
    expect(photos.objects.has(`anna/${PHOTO}`)).toBe(true);
  });

  it("US-WAC-08 a deleted row without a photo is dropped without a photo removal", async () => {
    const plain = await measurements.create("anna", {
      specimenId: E1,
      date: "2026-10-01",
      value: 12,
      quality: "healthy",
      note: null,
      ratedBy: "keeper",
    });
    if (plain === "specimen_unknown") throw new Error("seed");
    const at = new Date("2026-10-02T22:00:00Z");
    await measurements.remove("anna", plain.id, at);
    const spy = vi.spyOn(photos, "remove");
    await purge(payloadOf(at, plain.id));
    expect(spy).not.toHaveBeenCalled();
    expect(measurements.deleted).toHaveLength(1);
  });

  it("US-WAC-08 a photo that cannot be removed keeps the deleted row and fails the job, so it retries", async () => {
    const failing = {
      remove: async () => failed(appError("system.unexpected")),
    };
    await expect(purge(payloadOf(DELETED_AT), failing)).rejects.toThrow("photo not removed");
    expect(measurements.deleted).toHaveLength(1);
  });

  it("US-WAC-08 a job without an account id is refused and removes nothing", async () => {
    await expect(
      measurementPurgeJob({ tombstones: measurements, photos })(
        jobFor({ measurementId: ID, deletedAt: DELETED_AT.toISOString() }),
        LATER,
      ),
    ).rejects.toThrow("job without account id");
    expect(measurements.deleted).toHaveLength(1);
  });
});
