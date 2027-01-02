import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { variegationRecord } from "../../index";
import { SpecimenStub } from "../../shared/test-helpers";
import { InMemoryVariegation, variegatedSpecies } from "../../shared/variegation-test-helpers";

const E1 = "00000000-0000-4000-8000-000000000001";
const E2 = "00000000-0000-4000-8000-000000000002";
const anna = { userId: "anna" };
// 2026-10-02 23:30 UTC: already 3 October in Berlin, still 2 October in New York (NFR-08).
const NOW = new Date("2026-10-02T23:30:00Z");

let events: InMemoryVariegation;
let idem: InMemoryIdempotencyStore;
let counter = 0;
let switchedOff = false;
let variegated = true;
let archived: readonly string[] = [];

const record = (input: unknown, context = anna, key = `k${++counter}`) =>
  execute(
    variegationRecord({
      events,
      specimens: new SpecimenStub({ anna: [E1], ben: [E2] }, archived),
      species: variegatedSpecies(variegated),
      keeperOff: async () => switchedOff,
      clock: () => NOW,
    }),
    { idempotency: idem },
    { context, input, idempotencyKey: key },
  );
const input = (extra: Record<string, unknown> = {}) => ({
  specimenId: E1,
  timeZone: "Europe/Berlin",
  type: "reverted_green_leaf",
  ...extra,
});

beforeEach(() => {
  events = new InMemoryVariegation({ anna: [E1], ben: [E2] });
  idem = new InMemoryIdempotencyStore();
  switchedOff = false;
  variegated = true;
  archived = [];
});

describe("US-VAR-07 log a variegation event", () => {
  it.each([
    "reverted_green_leaf",
    "all_white_leaf",
    "half_moon_leaf",
    "cut_back_node",
    "variegated_leaf",
  ])("US-VAR-07 logs the type %s with today's local date and no note", async (type) => {
    const r = await record(input({ type }));
    expect(r).toMatchObject({
      ok: true,
      value: { specimenId: E1, date: "2026-10-03", type, note: null, photo: null },
    });
    expect(events.rows).toHaveLength(1);
  });

  it("US-VAR-07 an earlier date and a leaf note are stored as typed, the note trimmed", async () => {
    const r = await record(input({ date: "2026-09-20", note: "  3. Blatt von unten " }));
    expect(r).toMatchObject({
      ok: true,
      value: { date: "2026-09-20", note: "3. Blatt von unten" },
    });
  });

  it("US-VAR-07 the date is the keeper's local day, not the UTC day (NFR-08)", async () => {
    const r = await record(input({ timeZone: "America/New_York" }));
    expect(r).toMatchObject({ ok: true, value: { date: "2026-10-02" } });
  });

  it("US-VAR-07 a date in the future is refused with variegation.date_in_future and nothing is written", async () => {
    const r = await record(input({ date: "2026-10-04" }));
    expect(r).toMatchObject({
      ok: false,
      error: { code: "variegation.date_in_future", details: [{ field: "date" }] },
    });
    expect(events.writes).toBe(0);
  });

  it("US-VAR-07 a plant that is not a variegated cultivar logs nothing: variegation.not_variegated", async () => {
    variegated = false;
    const r = await record(input());
    expect(r).toMatchObject({ ok: false, error: { code: "variegation.not_variegated" } });
    expect(events.writes).toBe(0);
  });

  it.each([undefined, "green", "REVERTED_GREEN_LEAF", 1])(
    "US-VAR-07 the type %s is refused and nothing is written",
    async (type) => {
      const r = await record(input({ type }));
      expect(r).toMatchObject({ ok: false, error: { code: "input.invalid" } });
      expect(events.writes).toBe(0);
    },
  );

  it.each(["", "   ", "x".repeat(501), 7])(
    "US-VAR-07 the leaf note %s is refused with variegation.note_invalid and nothing is written",
    async (note) => {
      const r = await record(input({ note }));
      expect(r).toMatchObject({ ok: false, error: { code: "variegation.note_invalid" } });
      expect(events.writes).toBe(0);
    },
  );

  it("US-VAR-07 a leaf note of exactly 500 characters is stored, counted in characters not bytes", async () => {
    const note = "🌿".repeat(500);
    const r = await record(input({ note }));
    expect(r).toMatchObject({ ok: true, value: { note } });
  });

  it("US-VAR-07 another keeper's plant answers specimen.not_found and nothing is written (P-04)", async () => {
    const r = await record(input({ specimenId: E2 }));
    expect(r).toMatchObject({ ok: false, error: { code: "specimen.not_found" } });
    expect(events.writes).toBe(0);
  });

  it("US-VAR-07 an archived plant takes no event", async () => {
    archived = [E1];
    const r = await record(input());
    expect(r).toMatchObject({ ok: false, error: { code: "specimen.archived" } });
    expect(events.writes).toBe(0);
  });

  it("US-VAR-07 with the variegation switch off nothing is written: onboarding.keeper_off (US-ONB-09)", async () => {
    switchedOff = true;
    const r = await record(input());
    expect(r).toMatchObject({
      ok: false,
      error: { code: "onboarding.keeper_off", data: { id: "variegation" } },
    });
    expect(events.writes).toBe(0);
  });

  it("US-VAR-07 sending the same save again writes one event and answers the same (US-QS-03)", async () => {
    const first = await record(input(), anna, "same");
    const second = await record(input(), anna, "same");
    expect(second).toEqual(first);
    expect(events.rows).toHaveLength(1);
  });

  it("US-VAR-07 without a signed-in keeper nothing is written", async () => {
    const r = await record(input(), { userId: null } as never);
    expect(r).toMatchObject({ ok: false, error: { code: "access.not_signed_in" } });
    expect(events.writes).toBe(0);
  });
});
