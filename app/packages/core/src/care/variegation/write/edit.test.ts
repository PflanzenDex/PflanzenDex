import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { InMemoryJobQueue } from "../../../jobs/test-helpers";
import { VARIEGATION_PHOTO_PURGE_JOB, variegationCorrect, variegationRemove } from "../../index";
import { SpecimenStub } from "../../shared/test-helpers";
import { InMemoryVariegation } from "../../shared/variegation-test-helpers";

const E1 = "00000000-0000-4000-8000-000000000001";
const E2 = "00000000-0000-4000-8000-000000000002";
const E3 = "00000000-0000-4000-8000-000000000003";
const anna = { userId: "anna" };
const ben = { userId: "ben" };
const PHOTO = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d.webp";
const NOW = new Date("2026-10-02T23:30:00Z");
const ownership = { anna: [E1, E3], ben: [E2] };

let events: InMemoryVariegation;
let queue: InMemoryJobQueue;
let idem: InMemoryIdempotencyStore;
let counter = 0;
let switchedOff = false;
let archived: readonly string[] = [];
let EVENT = "";

const deps = () => ({
  events,
  specimens: new SpecimenStub(ownership, archived),
  queue,
  keeperOff: async () => switchedOff,
  clock: () => NOW,
});
const correct = (input: unknown, context = anna, key = `k${++counter}`) =>
  execute(
    variegationCorrect(deps()),
    { idempotency: idem },
    { context, input, idempotencyKey: key },
  );
const remove = (input: unknown, context = anna, key = `k${++counter}`) =>
  execute(
    variegationRemove(deps()),
    { idempotency: idem },
    { context, input, idempotencyKey: key },
  );

const change = (extra: Record<string, unknown> = {}) => ({
  specimenId: E1,
  eventId: EVENT,
  timeZone: "Europe/Berlin",
  date: "2026-09-25",
  type: "half_moon_leaf",
  note: "Neues Blatt",
  confirmed: true,
  ...extra,
});
const removal = (extra: Record<string, unknown> = {}) => ({
  specimenId: E1,
  eventId: EVENT,
  confirmed: true,
  ...extra,
});
/** The purge jobs ordered so far (the test queue numbers its jobs j1, j2, …). */
const purged = () =>
  ["j1", "j2", "j3"]
    .flatMap((id) => queue.get(id) ?? [])
    .filter((job) => job.type === VARIEGATION_PHOTO_PURGE_JOB);

beforeEach(async () => {
  events = new InMemoryVariegation(ownership);
  queue = new InMemoryJobQueue();
  idem = new InMemoryIdempotencyStore();
  switchedOff = false;
  archived = [];
  const row = await events.create("anna", {
    specimenId: E1,
    date: "2026-10-01",
    type: "reverted_green_leaf",
    note: "Unten",
  });
  if (row === "specimen_unknown") throw new Error("seed");
  await events.setPhoto("anna", { specimenId: E1, eventId: row.id }, PHOTO, { replace: false });
  EVENT = row.id;
  events.writes = 0;
});

describe("US-VAR-07 correct a variegation event", () => {
  it("US-VAR-07 sets date, type and note and keeps the photo", async () => {
    const r = await correct(change());
    expect(r).toMatchObject({
      ok: true,
      value: { date: "2026-09-25", type: "half_moon_leaf", note: "Neues Blatt", photo: PHOTO },
    });
    expect(purged()).toHaveLength(0);
  });

  it("US-VAR-07 a cleared note is stored as no note", async () => {
    const r = await correct(change({ note: null }));
    expect(r).toMatchObject({ ok: true, value: { note: null } });
  });

  it("US-VAR-07 removing the photo takes it off the event and orders the removal of its object", async () => {
    const r = await correct(change({ removePhoto: true }));
    expect(r).toMatchObject({ ok: true, value: { photo: null } });
    expect(purged()).toMatchObject([{ payload: { accountId: "anna", photo: PHOTO } }]);
  });

  it.each([undefined, false, "true"])(
    "US-VAR-07 without an explicit confirmation (%s) nothing changes",
    async (confirmed) => {
      const r = await correct(change({ confirmed }));
      expect(r).toMatchObject({
        ok: false,
        error: { code: "input.invalid", details: [{ field: "confirmed" }] },
      });
      expect(events.writes).toBe(0);
    },
  );

  it("US-VAR-07 a date in the future is refused and nothing changes", async () => {
    const r = await correct(change({ date: "2026-10-04" }));
    expect(r).toMatchObject({ ok: false, error: { code: "variegation.date_in_future" } });
    expect(events.writes).toBe(0);
  });

  it("US-VAR-07 another keeper's event is variegation.not_found and nothing changes (P-04)", async () => {
    const r = await correct(change(), ben);
    expect(r).toMatchObject({ ok: false, error: { code: "variegation.not_found" } });
    expect(events.writes).toBe(0);
  });

  it("US-VAR-07 an event of another plant is variegation.not_found", async () => {
    const r = await correct(change({ specimenId: E3 }));
    expect(r).toMatchObject({ ok: false, error: { code: "variegation.not_found" } });
  });

  it("US-VAR-07 an archived plant's event is not corrected", async () => {
    archived = [E1];
    const r = await correct(change());
    expect(r).toMatchObject({ ok: false, error: { code: "specimen.archived" } });
    expect(events.writes).toBe(0);
  });

  it("US-VAR-07 with the variegation switch off nothing changes: onboarding.keeper_off (US-ONB-09)", async () => {
    switchedOff = true;
    const r = await correct(change({ removePhoto: true }));
    expect(r).toMatchObject({ ok: false, error: { code: "onboarding.keeper_off" } });
    expect(events.writes).toBe(0);
    expect(purged()).toHaveLength(0);
  });
});

describe("US-VAR-07 remove a variegation event", () => {
  it("US-VAR-07 removes the event and orders the removal of its photo object", async () => {
    const r = await remove(removal());
    expect(r).toEqual({ ok: true, value: { id: EVENT } });
    expect(events.rows).toHaveLength(0);
    expect(purged()).toMatchObject([{ payload: { accountId: "anna", photo: PHOTO } }]);
  });

  it("US-VAR-07 an event without a photo orders no removal of an object", async () => {
    await events.update("anna", E1, EVENT, {
      date: "2026-10-01",
      type: "cut_back_node",
      note: null,
      removePhoto: true,
    });
    await remove(removal());
    expect(purged()).toHaveLength(0);
  });

  it.each([undefined, false])(
    "US-VAR-07 without an explicit confirmation (%s) nothing is removed",
    async (confirmed) => {
      const r = await remove(removal({ confirmed }));
      expect(r).toMatchObject({ ok: false, error: { code: "input.invalid" } });
      expect(events.rows).toHaveLength(1);
      expect(purged()).toHaveLength(0);
    },
  );

  it("US-VAR-07 another keeper removes nothing: variegation.not_found (P-04)", async () => {
    const r = await remove(removal(), ben);
    expect(r).toMatchObject({ ok: false, error: { code: "variegation.not_found" } });
    expect(events.rows).toHaveLength(1);
    expect(purged()).toHaveLength(0);
  });

  it("US-VAR-07 with the variegation switch off nothing is removed (US-ONB-09)", async () => {
    switchedOff = true;
    const r = await remove(removal());
    expect(r).toMatchObject({ ok: false, error: { code: "onboarding.keeper_off" } });
    expect(events.rows).toHaveLength(1);
  });

  it.each([
    ["remove", () => remove(removal())],
    ["correct", () => correct(change({ removePhoto: true }))],
  ])("US-VAR-07 %s reports a refused purge order, never drops it (P-10)", async (_, run) => {
    // A name longer than a job key can hold: the queue refuses the order.
    const long = `${"a".repeat(200)}.webp`;
    await events.setPhoto("anna", { specimenId: E1, eventId: EVENT }, long, { replace: true });
    expect(await run()).toMatchObject({ ok: false, error: { code: "system.unexpected" } });
  });

  it("US-VAR-07 the same removal sent again answers the same (US-QS-03)", async () => {
    const first = await remove(removal(), anna, "same");
    const second = await remove(removal(), anna, "same");
    expect(second).toEqual(first);
    expect(purged()).toHaveLength(1);
  });
});
