import { describe, expect, it } from "vitest";
import { execute } from "../../kernel";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import type { SpecimenRow } from "../../collection";
import { InMemoryWatering } from "../test-helpers";
import {
  WATERING_AHEAD_DAYS,
  monitoringWater,
  wateringAhead,
  wateringDue,
  wateringOccasions,
  wateringPlan,
  type WateringCandidate,
} from "./watering";

const cand = (over: Partial<WateringCandidate> = {}): WateringCandidate => ({
  specimenId: "s1",
  name: "Ficus",
  intervalDays: 7,
  lastWateredOn: "2026-10-03",
  since: "2026-01-01",
  ...over,
});

describe("US-MON-05 when a specimen is due", () => {
  it("US-MON-05 is due when the last entry plus the interval of the phase is today or earlier", () => {
    expect(wateringDue([cand()], "2026-10-09")).toEqual([]);
    expect(wateringDue([cand()], "2026-10-10")).toMatchObject([{ specimenId: "s1", daysSince: 7 }]);
    expect(wateringDue([cand()], "2026-10-20")).toMatchObject([{ daysSince: 17 }]);
  });

  it("US-MON-05 without an interval for the phase nothing is invented and nothing is reported (P-08)", () => {
    expect(wateringDue([cand({ intervalDays: null })], "2027-01-01")).toEqual([]);
  });

  it("US-MON-05 without a log entry the catch date is the start, without any date nothing is reported", () => {
    const never = cand({ lastWateredOn: null, since: "2026-10-01" });
    expect(wateringDue([never], "2026-10-08")).toMatchObject([{ lastWateredOn: null }]);
    expect(wateringDue([never], "2026-10-07")).toEqual([]);
    expect(wateringDue([cand({ lastWateredOn: null, since: null })], "2027-01-01")).toEqual([]);
  });

  it("US-MON-05 the most overdue comes first, then by name", () => {
    const list = wateringDue(
      [
        cand({ specimenId: "b", name: "Bambus", lastWateredOn: "2026-10-01" }),
        cand({ specimenId: "a", name: "Aloe", lastWateredOn: "2026-10-01" }),
        cand({ specimenId: "c", name: "Cissus", lastWateredOn: "2026-09-01" }),
      ],
      "2026-10-20",
    );
    expect(list.map((d) => d.specimenId)).toEqual(["c", "a", "b"]);
  });

  it("US-MON-05 the occasion has a stable id per specimen, says what was and what to do next", () => {
    const [seen, never] = wateringOccasions([
      ...wateringDue([cand()], "2026-10-10"),
      ...wateringDue(
        [cand({ specimenId: "s2", lastWateredOn: null, since: "2026-10-01" })],
        "2026-10-10",
      ),
    ]);
    expect(seen).toMatchObject({ id: "watering:s1", occasion: "watering" });
    expect(seen?.text).toContain("vor 7 Tagen");
    expect(never?.text).toContain("noch nie als gegossen eingetragen");
    expect(seen?.nextAction).toContain("trage sie als gegossen ein");
  });
});

describe("US-MON-05 WL-2 the plan of every plant with an interval", () => {
  it("US-MON-05 WL-2 lists every plant with an interval, due or not, by its next watering (inDays 0 or less = due)", () => {
    const plan = wateringPlan(
      [
        cand({ specimenId: "later", name: "Zamie", lastWateredOn: "2026-10-09" }),
        cand({ specimenId: "today", name: "Aloe", lastWateredOn: "2026-10-03" }),
        cand({ specimenId: "overdue", name: "Bambus", lastWateredOn: "2026-10-01" }),
        cand({ specimenId: "none", intervalDays: null }),
      ],
      "2026-10-10",
    );
    expect(plan.map((p) => [p.specimenId, p.inDays])).toEqual([
      ["overdue", -2],
      ["today", 0],
      ["later", 6],
    ]);
    expect(plan[0]).toMatchObject({ intervalDays: 7, daysSince: 9, lastWateredOn: "2026-10-01" });
  });

  it("US-MON-05 WL-2 has no day window: a plant due in a year is listed, one without an interval or start is not (P-08)", () => {
    const far = cand({ intervalDays: 365, lastWateredOn: "2026-10-09" });
    expect(wateringPlan([far], "2026-10-10")).toMatchObject([{ inDays: 364 }]);
    expect(wateringPlan([cand({ lastWateredOn: null, since: null })], "2026-10-10")).toEqual([]);
  });

  it("US-MON-05 WL-2 ties by the next date go to the name; the due ones of wateringDue are the plan's first rows", () => {
    const list = [
      cand({ specimenId: "b", name: "Bambus", lastWateredOn: "2026-10-01" }),
      cand({ specimenId: "a", name: "Aloe", lastWateredOn: "2026-10-01" }),
      cand({ specimenId: "c", name: "Cissus", lastWateredOn: "2026-10-09" }),
    ];
    expect(wateringPlan(list, "2026-10-10").map((p) => p.specimenId)).toEqual(["a", "b", "c"]);
    expect(wateringDue(list, "2026-10-10").map((d) => d.specimenId)).toEqual(["a", "b"]);
  });
});

describe("US-MON-05 WL-2 the page lists the plants up to 7 days ahead", () => {
  const list = [
    cand({ specimenId: "overdue", name: "Bambus", lastWateredOn: "2026-10-01" }),
    cand({ specimenId: "today", name: "Aloe", lastWateredOn: "2026-10-03" }),
    cand({ specimenId: "d1", name: "Cissus", lastWateredOn: "2026-10-04" }),
    cand({ specimenId: "d7", name: "Efeu", lastWateredOn: "2026-10-10" }),
    cand({ specimenId: "d8", name: "Farn", intervalDays: 8, lastWateredOn: "2026-10-10" }),
    cand({ specimenId: "d14", name: "Zamie", intervalDays: 14, lastWateredOn: "2026-10-09" }),
    cand({ specimenId: "none", intervalDays: null }),
  ];

  it("US-MON-05 WL-2 the window is 7 days (owner decision 2026-12-13)", () => {
    expect(WATERING_AHEAD_DAYS).toBe(7);
  });

  it("US-MON-05 WL-2 'Später' holds the plants due in 1 to 7 days; a plant due in 8 days or more is not listed", () => {
    const ahead = wateringAhead(list, "2026-10-10");
    expect(ahead.map((p) => [p.specimenId, p.inDays])).toEqual([
      ["overdue", -2],
      ["today", 0],
      ["d1", 1],
      ["d7", 7],
    ]);
    expect(wateringPlan(list, "2026-10-10").map((p) => p.specimenId)).toEqual([
      "overdue",
      "today",
      "d1",
      "d7",
      "d8",
      "d14",
    ]);
  });

  it("US-MON-05 WL-2 the window cuts nothing that is due: overdue and today stay, the due plants of wateringDue are listed", () => {
    const ahead = wateringAhead(list, "2026-10-10");
    const due = wateringDue(list, "2026-10-10").map((d) => d.specimenId);
    expect(ahead.filter((p) => p.inDays <= 0).map((p) => p.specimenId)).toEqual(due);
    expect(wateringAhead([cand({ lastWateredOn: "2026-06-01" })], "2026-10-10")).toMatchObject([
      { inDays: -124 },
    ]);
  });

  it("US-MON-05 WL-2 a plant enters the list on the day it is 7 days away, and a plant without an interval or a start never does (P-08)", () => {
    const far = cand({ intervalDays: 14, lastWateredOn: "2026-10-10" });
    expect(wateringAhead([far], "2026-10-10")).toEqual([]);
    expect(wateringAhead([far], "2026-10-16")).toEqual([]);
    expect(wateringAhead([far], "2026-10-17")).toMatchObject([{ inDays: 7 }]);
    expect(wateringAhead([cand({ lastWateredOn: null, since: null })], "2026-10-10")).toEqual([]);
  });
});

const row = (id: string, status: SpecimenRow["status"]) => ({ id, status }) as SpecimenRow;
const idempotency = new InMemoryIdempotencyStore();
let n = 0;
const call = (userId: string | null, input: unknown, key = `k${++n}`) => ({
  context: { userId, timeZone: "Europe/Berlin" },
  input,
  idempotencyKey: key,
});
const setup = () => {
  const watering = new InMemoryWatering();
  const mine = [
    row("00000000-0000-4000-8000-000000000001", "plant"),
    row("00000000-0000-4000-8000-000000000002", "cutting"),
    row("00000000-0000-4000-8000-000000000003", "archived"),
  ];
  const op = monitoringWater({
    specimens: { list: async (u) => (u === "anna" ? mine : []) },
    watering,
    // 2026-10-10 23:30 UTC is already 11 October in Berlin (NFR-08).
    clock: () => new Date("2026-10-10T23:30:00Z"),
  });
  return { op, watering };
};

describe("US-MON-05 log 'watered'", () => {
  it("US-MON-05 writes one entry per specimen on the local date, several in one step", async () => {
    const { op, watering } = setup();
    const r = await execute(
      op,
      { idempotency },
      call("anna", {
        specimenIds: [
          "00000000-0000-4000-8000-000000000001",
          "00000000-0000-4000-8000-000000000002",
        ],
        timeZone: "Europe/Berlin",
      }),
    );
    expect(r).toMatchObject({ ok: true, value: { date: "2026-10-11", created: 2 } });
    expect([
      ...(await watering.lastWatered("anna", [
        "00000000-0000-4000-8000-000000000001",
        "00000000-0000-4000-8000-000000000002",
      ])),
    ]).toEqual([
      ["00000000-0000-4000-8000-000000000001", "2026-10-11"],
      ["00000000-0000-4000-8000-000000000002", "2026-10-11"],
    ]);
  });

  it("US-MON-05 a repeat or the same specimen twice writes once (US-QS-03)", async () => {
    const { op, watering } = setup();
    const input = {
      specimenIds: ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000001"],
      timeZone: "Europe/Berlin",
    };
    await execute(op, { idempotency }, call("anna", input));
    const again = await execute(op, { idempotency }, call("anna", input));
    expect(again).toMatchObject({ ok: true, value: { created: 0 } });
    expect(watering.entries.size).toBe(1);
  });

  it("US-MON-05 an archived or foreign specimen stops the whole step and writes nothing", async () => {
    const { op, watering } = setup();
    const archived = await execute(
      op,
      { idempotency },
      call("anna", {
        specimenIds: [
          "00000000-0000-4000-8000-000000000001",
          "00000000-0000-4000-8000-000000000003",
        ],
        timeZone: "UTC",
      }),
    );
    expect(archived).toMatchObject({ ok: false, error: { code: "specimen.archived" } });
    const foreign = await execute(
      op,
      { idempotency },
      call("ben", { specimenIds: ["00000000-0000-4000-8000-000000000001"], timeZone: "UTC" }),
    );
    expect(foreign).toMatchObject({ ok: false, error: { code: "specimen.not_found" } });
    expect(watering.entries.size).toBe(0);
  });

  it("US-MON-05 refuses an empty list, a bad zone and a missing sign-in", async () => {
    const { op } = setup();
    for (const bad of [
      { specimenIds: [], timeZone: "UTC" },
      { specimenIds: ["00000000-0000-4000-8000-000000000001"], timeZone: "x" },
    ])
      expect(await execute(op, { idempotency }, call("anna", bad))).toMatchObject({
        ok: false,
        error: { code: "input.invalid" },
      });
    expect(
      await execute(
        op,
        { idempotency },
        call(null, { specimenIds: ["00000000-0000-4000-8000-000000000001"], timeZone: "UTC" }),
      ),
    ).toMatchObject({
      ok: false,
      error: { code: "access.not_signed_in" },
    });
  });
});

const P1 = "00000000-0000-4000-8000-000000000001";
const P2 = "00000000-0000-4000-8000-000000000002";
describe("US-QS-32 the answer names the plants whose entry the write made (createdSpecimenIds)", () => {
  const water = (op: ReturnType<typeof setup>["op"], specimenIds: string[]) =>
    execute(op, { idempotency }, call("anna", { specimenIds, timeZone: "Europe/Berlin" }));

  it("US-QS-32: only the new entries are named, in the order of the request, each plant once", async () => {
    const { op } = setup();
    const first = await water(op, [P1]);
    expect(first.ok && first.value).toEqual({
      date: "2026-10-11",
      specimens: [P1],
      created: 1,
      createdSpecimenIds: [P1],
    });
    const both = await water(op, [P2, P1, P2]);
    expect(both.ok && both.value).toEqual({
      date: "2026-10-11",
      specimens: [P2, P1],
      created: 1,
      createdSpecimenIds: [P2],
    });
  });

  it("US-QS-32: a write that makes no entry names none", async () => {
    const { op } = setup();
    await water(op, [P1, P2]);
    const again = await water(op, [P1, P2]);
    expect(again).toMatchObject({ ok: true, value: { created: 0, createdSpecimenIds: [] } });
  });
});

const S1 = "00000000-0000-4000-8000-000000000001";
const S2 = "00000000-0000-4000-8000-000000000002";
// The setup's clock is 2026-10-10 23:30 UTC: 11 October in Berlin, still 10 October in UTC and in Los Angeles is 16:30.
describe("US-KI-14 US-MON-05 the day of a drafted watering (monitoring.water with date)", () => {
  it("US-KI-14 an earlier day given by the draft is logged on that day, not on the day of the confirmation", async () => {
    const { op, watering } = setup();
    const r = await execute(
      op,
      { idempotency },
      call("anna", { specimenIds: [S1], timeZone: "Europe/Berlin", date: "2026-10-08" }),
    );
    expect(r).toMatchObject({ ok: true, value: { date: "2026-10-08", created: 1 } });
    expect(await watering.lastWatered("anna", [S1])).toEqual(new Map([[S1, "2026-10-08"]]));
  });

  it("US-KI-14 a date null or missing is today, as before the draft date existed", async () => {
    const { op, watering } = setup();
    expect(
      await execute(
        op,
        { idempotency },
        call("anna", { specimenIds: [S1], timeZone: "Europe/Berlin", date: null }),
      ),
    ).toMatchObject({ ok: true, value: { date: "2026-10-11" } });
    expect(
      await execute(
        op,
        { idempotency },
        call("anna", { specimenIds: [S2], timeZone: "Europe/Berlin" }),
      ),
    ).toMatchObject({ ok: true, value: { date: "2026-10-11" } });
    expect(watering.entries.size).toBe(2);
  });

  it("US-KI-14 a date after today in the keeper's zone is refused as input.invalid on the field date; nothing is written", async () => {
    const { op, watering } = setup();
    const r = await execute(
      op,
      { idempotency },
      call("anna", { specimenIds: [S1], timeZone: "Europe/Berlin", date: "2026-10-12" }),
    );
    expect(r).toMatchObject({
      ok: false,
      error: { code: "input.invalid", details: [{ field: "date", code: "input.invalid" }] },
    });
    expect(watering.entries.size).toBe(0);
  });

  it("US-KI-14 'today' is the date in the given zone: 11 October is refused in UTC (10 October there) and accepted in Berlin", async () => {
    const { op } = setup();
    expect(
      await execute(
        op,
        { idempotency },
        call("anna", { specimenIds: [S1], timeZone: "UTC", date: "2026-10-11" }),
      ),
    ).toMatchObject({ ok: false, error: { code: "input.invalid" } });
    expect(
      await execute(
        op,
        { idempotency },
        call("anna", { specimenIds: [S1], timeZone: "Europe/Berlin", date: "2026-10-11" }),
      ),
    ).toMatchObject({ ok: true, value: { date: "2026-10-11" } });
  });

  it("US-KI-14 a date that does not exist in the calendar (31 February) or is before 1900 is refused as input.invalid", async () => {
    const { op, watering } = setup();
    for (const date of ["2026-02-31", "1899-12-31"])
      expect(
        await execute(
          op,
          { idempotency },
          call("anna", { specimenIds: [S1], timeZone: "Europe/Berlin", date }),
        ),
      ).toMatchObject({ ok: false, error: { code: "input.invalid" } });
    expect(watering.entries.size).toBe(0);
  });

  it("US-KI-14 the same day already logged: the confirmation succeeds and writes no second entry", async () => {
    const { op, watering } = setup();
    watering.entries.add(`anna|${S1}|2026-10-08`);
    const r = await execute(
      op,
      { idempotency },
      call("anna", { specimenIds: [S1], timeZone: "Europe/Berlin", date: "2026-10-08" }),
    );
    expect(r).toMatchObject({ ok: true, value: { date: "2026-10-08", created: 0 } });
    expect(watering.entries.size).toBe(1);
  });

  it("US-KI-14 a watering logged on a later day stays the last one: the older draft day is added, lastWatered does not move back", async () => {
    const { op, watering } = setup();
    watering.entries.add(`anna|${S1}|2026-10-10`);
    const r = await execute(
      op,
      { idempotency },
      call("anna", { specimenIds: [S1], timeZone: "Europe/Berlin", date: "2026-10-08" }),
    );
    expect(r).toMatchObject({ ok: true, value: { created: 1 } });
    expect(watering.entries.size).toBe(2);
    expect(await watering.lastWatered("anna", [S1])).toEqual(new Map([[S1, "2026-10-10"]]));
  });

  it("US-KI-14 a draft's day is logged as it is stored: the confirmation on a later day does not recompute it", async () => {
    const { watering } = setup();
    // The same draft confirmed on 11 October (Berlin) logs 8 October, the day it was sent, not the day of the click.
    const later = monitoringWater({
      specimens: { list: async () => [{ id: S1, status: "plant" } as SpecimenRow] },
      watering,
      clock: () => new Date("2026-10-11T09:00:00Z"),
    });
    const r = await execute(
      later,
      { idempotency },
      call("anna", { specimenIds: [S1], timeZone: "Europe/Berlin", date: "2026-10-08" }),
    );
    expect(r).toMatchObject({ ok: true, value: { date: "2026-10-08", created: 1 } });
    expect(await watering.lastWatered("anna", [S1])).toEqual(new Map([[S1, "2026-10-08"]]));
  });

  it("US-KI-14 a draft made before the date existed (no date in its content) is still adoptable and logs today", async () => {
    const { op, watering } = setup();
    const old = { specimenIds: [S1], timeZone: "Europe/Berlin" };
    const r = await execute(op, { idempotency }, call("anna", old));
    expect(r).toMatchObject({ ok: true, value: { date: "2026-10-11", created: 1 } });
    expect(await watering.lastWatered("anna", [S1])).toEqual(new Map([[S1, "2026-10-11"]]));
  });
});
