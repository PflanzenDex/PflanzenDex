import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { InMemoryJobQueue } from "../../../jobs/test-helpers";
import type { JobRow } from "../../../jobs";
import { appError, failed, ok } from "../../../kernel";
import {
  VARIEGATION_PHOTO_PURGE_JOB,
  variegationPhoto,
  variegationPhotoFile,
  variegationPhotoPurgeJob,
  type PhotoRemoval,
} from "../../index";
import { PhotoStorageStub, SpecimenStub } from "../../shared/test-helpers";
import { InMemoryVariegation } from "../../shared/variegation-test-helpers";

const E1 = "00000000-0000-4000-8000-000000000001";
const E2 = "00000000-0000-4000-8000-000000000002";
const anna = { userId: "anna" };
const ben = { userId: "ben" };
const DIGEST = "a".repeat(64);
const NOW = new Date("2026-10-02T23:30:00Z");
const ownership = { anna: [E1], ben: [E2] };

let events: InMemoryVariegation;
let queue: InMemoryJobQueue;
let storage: PhotoStorageStub;
let idem: InMemoryIdempotencyStore;
let counter = 0;
let names = 0;
let switchedOff = false;
let archived: readonly string[] = [];
let EVENT = "";

const upload = { bytes: new Uint8Array([1, 2, 3]), contentType: "image/jpeg" };
const photo = (input: Record<string, unknown> = {}, context = anna, key = `k${++counter}`) =>
  execute(
    variegationPhoto({
      events,
      specimens: new SpecimenStub(ownership, archived),
      storage,
      queue,
      keeperOff: async () => switchedOff,
      newName: () => `name-${++names}`,
      upload,
      clock: () => NOW,
    }),
    { idempotency: idem },
    {
      context,
      input: { specimenId: E1, eventId: EVENT, digest: DIGEST, ...input },
      idempotencyKey: key,
    },
  );
const stored = () => [...storage.objects].sort();
/** The purge jobs ordered so far (the test queue numbers its jobs j1, j2, …). */
const purged = () =>
  ["j1", "j2", "j3"]
    .flatMap((id) => queue.get(id) ?? [])
    .filter((job) => job.type === VARIEGATION_PHOTO_PURGE_JOB);

beforeEach(async () => {
  events = new InMemoryVariegation(ownership);
  queue = new InMemoryJobQueue();
  storage = new PhotoStorageStub();
  idem = new InMemoryIdempotencyStore();
  switchedOff = false;
  archived = [];
  names = 0;
  const row = await events.create("anna", {
    specimenId: E1,
    date: "2026-10-01",
    type: "all_white_leaf",
    note: null,
  });
  if (row === "specimen_unknown") throw new Error("seed");
  EVENT = row.id;
  events.writes = 0;
});

describe("US-VAR-07 the photo of a variegation event", () => {
  it("US-VAR-07 stores the processed photo on the event", async () => {
    const r = await photo();
    expect(r).toMatchObject({
      ok: true,
      value: { eventId: EVENT, photo: "name-1.webp", replaced: false },
    });
    expect(events.rows[0]?.photo).toBe("name-1.webp");
    expect(stored()).toEqual(["anna/name-1.webp"]);
  });

  it("US-VAR-07 a second photo needs replace; the old object is removed then", async () => {
    await photo();
    const refused = await photo({ digest: "b".repeat(64) });
    expect(refused).toMatchObject({ ok: false, error: { code: "variegation.photo_exists" } });
    expect(events.rows[0]?.photo).toBe("name-1.webp");

    const replaced = await photo({ replace: true, digest: "b".repeat(64) });
    expect(replaced).toMatchObject({ ok: true, value: { replaced: true } });
    expect(purged()).toMatchObject([{ payload: { accountId: "anna", photo: "name-1.webp" } }]);
  });

  it("US-VAR-07 a refused purge order of the old object is reported, never dropped (P-10)", async () => {
    // A name longer than a job key can hold: the queue refuses the order.
    const long = `${"a".repeat(200)}.webp`;
    await events.setPhoto("anna", { specimenId: E1, eventId: EVENT }, long, { replace: false });
    const r = await photo({ replace: true });
    expect(r).toMatchObject({ ok: false, error: { code: "system.unexpected" } });
  });

  it("US-VAR-07 a refused upload changes nothing (media rules of US-WAC-06)", async () => {
    storage.refusal = "media.not_an_image";
    const r = await photo();
    expect(r).toMatchObject({ ok: false, error: { code: "media.not_an_image" } });
    expect(events.rows[0]?.photo).toBeNull();
    expect(events.writes).toBe(0);
  });

  it("US-VAR-07 an event that is gone while the photo is stored keeps no object", async () => {
    const find = events.find.bind(events);
    let reads = 0;
    events.find = async (...args) => (++reads > 1 ? null : find(...args));
    events.setPhoto = async () => null;
    const r = await photo();
    expect(r).toMatchObject({ ok: false, error: { code: "variegation.not_found" } });
    expect(stored()).toEqual([]);
  });

  it("US-VAR-07 another keeper gets variegation.not_found and no object is stored (P-04)", async () => {
    const r = await photo({}, ben);
    expect(r).toMatchObject({ ok: false, error: { code: "variegation.not_found" } });
    expect(storage.calls).toBe(0);
  });

  it("US-VAR-07 an archived plant takes no photo", async () => {
    archived = [E1];
    const r = await photo();
    expect(r).toMatchObject({ ok: false, error: { code: "specimen.archived" } });
    expect(storage.calls).toBe(0);
  });

  it("US-VAR-07 with the variegation switch off nothing is stored (US-ONB-09)", async () => {
    switchedOff = true;
    const r = await photo();
    expect(r).toMatchObject({ ok: false, error: { code: "onboarding.keeper_off" } });
    expect(storage.calls).toBe(0);
  });

  it("US-VAR-07 the same upload sent again stores one photo (US-QS-03)", async () => {
    const first = await photo({}, anna, "same");
    const second = await photo({}, anna, "same");
    expect(second).toEqual(first);
    expect(stored()).toEqual(["anna/name-1.webp"]);
  });
});

describe("US-VAR-07 reading the photo of an event", () => {
  // The stub answers with what was asked for, as the content type.
  const images = {
    read: async (accountId: string, name: string, size: string) =>
      ok({ bytes: new Uint8Array(), contentType: `${accountId}/${name}/${size}` }),
  };
  const read = (userId: string, eventId: string, sizes?: readonly string[]) =>
    variegationPhotoFile({ events, specimens: new SpecimenStub(ownership), images }, userId, {
      specimenId: E1,
      eventId,
      ...(sizes ? { sizes } : {}),
    });

  it("US-VAR-07 the owner reads the stored copy or the thumbnail", async () => {
    await photo();
    const r = await read("anna", EVENT, ["thumb"]);
    expect(r.ok && r.value.contentType).toBe("anna/name-1.webp/thumb");
  });

  it("US-VAR-07 a foreign keeper finds no plant, so nothing is read (P-04, P-05)", async () => {
    await photo();
    expect(await read("ben", EVENT)).toMatchObject({
      ok: false,
      error: { code: "specimen.not_found" },
    });
  });

  it("US-VAR-07 an event without a photo is variegation.photo_not_found", async () => {
    expect(await read("anna", EVENT)).toMatchObject({
      ok: false,
      error: { code: "variegation.photo_not_found" },
    });
  });
});

describe("US-VAR-07 removing a photo object in the background", () => {
  const purge = (payload: Record<string, unknown>, photos: PhotoRemoval = storage) =>
    variegationPhotoPurgeJob({ photos })({ payload } as unknown as JobRow, NOW);

  it("US-VAR-07 removes the object of the account", async () => {
    storage.objects.add("anna/old.webp");
    await purge({ accountId: "anna", photo: "old.webp" });
    expect(stored()).toEqual([]);
  });

  it("US-VAR-07 a failed removal throws, so the job retries", async () => {
    const down = { remove: async () => failed(appError("media.storage_unavailable")) };
    await expect(purge({ accountId: "anna", photo: "old.webp" }, down)).rejects.toThrow(
      "media.storage_unavailable",
    );
  });

  it.each([{ photo: "old.webp" }, { accountId: "anna" }, { accountId: "anna", photo: "../x" }])(
    "US-VAR-07 a job with a broken payload %o fails",
    async (payload) => {
      await expect(purge(payload)).rejects.toThrow();
    },
  );
});
