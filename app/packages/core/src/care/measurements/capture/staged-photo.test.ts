import { describe, expect, it } from "vitest";
import type { JobRow, NewJob } from "../../../jobs";
import { appError, failed, ok } from "../../../kernel";
import {
  orderStagedPhotoPurge,
  STAGED_PHOTO_PURGE_JOB,
  stagedPhotoName,
  stagedPhotoPurgeJob,
  stagedPhotoSchema,
  stagedPhotoStorage,
} from "./staged-photo";

const ANNA = "11111111-1111-4111-8111-111111111111";
const PHOTO = stagedPhotoName("22222222-2222-4222-8222-222222222222");
const content = {
  specimenId: "00000000-0000-4000-8000-000000000001",
  timeZone: "Europe/Berlin",
  date: "2026-12-01",
  digest: "a".repeat(64),
  photo: PHOTO,
  width: 800,
  height: 600,
};
const now = new Date("2026-12-28T10:00:00Z");
const jobOf = (payload: JobRow["payload"]) => ({ payload }) as JobRow;

describe("US-KI-14 a photo that waits for the keeper", () => {
  it("US-KI-14 the draft's content names the waiting photo; a name of another photo is refused", () => {
    expect(stagedPhotoSchema(content)).toEqual({ ok: true, value: content });
    for (const photo of ["22222222-2222-4222-8222-222222222222.webp", "../x.webp", null]) {
      const r = stagedPhotoSchema({ ...content, photo });
      expect(!r.ok && r.error.details).toEqual([{ field: "photo", code: "input.invalid" }]);
    }
  });

  it("US-KI-14 adopting stores a copy with the known size; a failed copy is the operation's refusal", async () => {
    const copies: string[][] = [];
    const removed: string[] = [];
    const images = {
      copy: async (...args: [string, string, string]) => {
        copies.push(args);
        return ok(undefined);
      },
      remove: async (_a: string, name: string) => {
        removed.push(name);
        return ok(undefined);
      },
    };
    const upload = { bytes: new Uint8Array(), contentType: "" };
    const storage = stagedPhotoStorage(images, content);
    expect(await storage.put(ANNA, "new.webp", upload)).toEqual(ok({ width: 800, height: 600 }));
    expect(copies).toEqual([[ANNA, PHOTO, "new.webp"]]);
    await storage.remove(ANNA, "new.webp");
    expect(removed).toEqual(["new.webp"]);
    const gone = { ...images, copy: async () => failed(appError("media.not_found")) };
    const r = await stagedPhotoStorage(gone, content).put(ANNA, "new.webp", upload);
    expect(!r.ok && r.error.code).toBe("media.not_found");
  });

  it("US-KI-14 P-10 the purge is ordered for the given time, removes the photo and retries when that fails", async () => {
    const jobs: NewJob[] = [];
    const queue = {
      enqueue: async (job: NewJob) => {
        jobs.push(job);
        return { job: {} as JobRow, created: true };
      },
    } as never;
    const runAt = new Date("2027-01-12T10:00:00Z");
    await orderStagedPhotoPurge(
      { queue, now: () => now },
      { accountId: ANNA, photo: PHOTO, runAt },
    );
    expect(jobs).toMatchObject([
      { type: STAGED_PHOTO_PURGE_JOB, runAt, payload: { accountId: ANNA, photo: PHOTO } },
    ]);
    const removed: string[][] = [];
    const purge = stagedPhotoPurgeJob({
      photos: {
        remove: async (...args) => {
          removed.push(args);
          return ok(undefined);
        },
      },
    });
    await purge(jobOf({ accountId: ANNA, photo: PHOTO }), now);
    expect(removed).toEqual([[ANNA, PHOTO]]);
    const down = stagedPhotoPurgeJob({
      photos: { remove: async () => failed(appError("media.storage_unavailable")) },
    });
    await expect(down(jobOf({ accountId: ANNA, photo: PHOTO }), now)).rejects.toThrow(
      "media.storage_unavailable",
    );
    // Only a waiting photo is ever purged this way, never the photo of a measurement.
    await expect(purge(jobOf({ accountId: ANNA, photo: "a.webp" }), now)).rejects.toThrow("name");
    await expect(purge(jobOf({ photo: PHOTO }), now)).rejects.toThrow("account id");
  });
});
