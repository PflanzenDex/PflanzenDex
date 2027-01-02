import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import { treatmentDelete, treatmentReschedule } from "../index";
import { SpecimenStub } from "../shared/test-helpers";
import { InMemoryTreatments } from "../treatment-data/treatment-test-helpers";

const E1 = "00000000-0000-4000-8000-000000000001";
const E3 = "00000000-0000-4000-8000-000000000003";
const T1 = "00000000-0000-4000-8000-0000000000a1";
const T2 = "00000000-0000-4000-8000-0000000000a2";
const DONE = "00000000-0000-4000-8000-0000000000a3";
const TB = "00000000-0000-4000-8000-0000000000b1";
const NONE = "00000000-0000-4000-8000-0000000000ff";
const anna = { userId: "anna" };

let treatments: InMemoryTreatments;
let idem: InMemoryIdempotencyStore;
let archived: readonly string[] = [];
let counter = 0;

const stubs = () => new SpecimenStub({ anna: [E1], ben: [E3] }, archived);
const move = (input: unknown, key = `m${++counter}`) =>
  execute(
    treatmentReschedule({ treatments, specimens: stubs() }),
    { idempotency: idem },
    { context: anna, input, idempotencyKey: key },
  );
const drop = (input: unknown, key = `d${++counter}`) =>
  execute(
    treatmentDelete({ treatments, specimens: stubs() }),
    { idempotency: idem },
    { context: anna, input, idempotencyKey: key },
  );
const row = (id: string) => treatments.rows.find((t) => t.id === id);

beforeEach(() => {
  treatments = new InMemoryTreatments({ anna: [E1], ben: [E3] });
  idem = new InMemoryIdempotencyStore();
  archived = [];
  counter = 0;
  const base = { reason: "Wollläuse", agent: null, courseId: "course-1", done: false };
  treatments.rows.push(
    { ...base, id: T1, specimenId: E1, dueAt: "2026-10-01", doneAt: null, userId: "anna" },
    { ...base, id: T2, specimenId: E1, dueAt: "2026-10-08", doneAt: null, userId: "anna" },
    {
      ...base,
      id: DONE,
      specimenId: E1,
      dueAt: "2026-09-20",
      done: true,
      doneAt: "2026-09-25",
      userId: "anna",
    },
    { ...base, id: TB, specimenId: E3, dueAt: "2026-10-01", doneAt: null, userId: "ben" },
  );
});

describe("US-BEH-01 move the date of one planned treatment (treatment.reschedule)", () => {
  it("US-BEH-01 moves only this date: the other date of the course stays", async () => {
    const r = await move({ id: T1, date: "2026-10-05" });
    expect(r).toMatchObject({ ok: true, value: { treatment: { id: T1, dueAt: "2026-10-05" } } });
    expect(row(T2)?.dueAt).toBe("2026-10-08");
    expect(row(T1)?.courseId).toBe("course-1");
  });

  it("US-BEH-01 a past day is allowed, as when planning", async () => {
    const r = await move({ id: T1, date: "2020-01-01" });
    expect(r).toMatchObject({ ok: true, value: { treatment: { dueAt: "2020-01-01" } } });
  });

  it("US-BEH-01 the same Idempotency-Key writes once", async () => {
    await move({ id: T1, date: "2026-10-05" }, "same");
    await move({ id: T1, date: "2026-10-05" }, "same");
    expect(treatments.writes).toBe(1);
  });

  it.each([
    ["no date", { id: T1 }, "date"],
    ["no real date", { id: T1, date: "2026-02-30" }, "date"],
    ["no id", { date: "2026-10-05" }, "id"],
  ])("US-BEH-01 invalid input (%s) writes nothing", async (_, input, field) => {
    const r = await move(input);
    expect(r.ok === false && r.error.code).toBe("input.invalid");
    expect(r.ok === false && r.error.details?.map((d) => d.field)).toEqual([field]);
    expect(treatments.writes).toBe(0);
  });
});

describe("US-BEH-01 delete one planned treatment (treatment.delete)", () => {
  it("US-BEH-01 deletes only this date: the other date of the course stays", async () => {
    const r = await drop({ id: T1 });
    expect(r).toMatchObject({ ok: true, value: { treatmentId: T1 } });
    expect(row(T1)).toBeUndefined();
    expect(row(T2)).toBeDefined();
  });

  it("US-BEH-01 the same Idempotency-Key answers the same and deletes once", async () => {
    await drop({ id: T1 }, "same");
    const again = await drop({ id: T1 }, "same");
    expect(again).toMatchObject({ ok: true, value: { treatmentId: T1 } });
    expect(treatments.writes).toBe(1);
  });
});

describe.each([
  ["treatment.reschedule", (id: string) => move({ id, date: "2026-10-05" })],
  ["treatment.delete", (id: string) => drop({ id })],
])("US-BEH-01 %s refuses", (_, call) => {
  it("US-BEH-01 an unknown id as treatment.not_found", async () => {
    const r = await call(NONE);
    expect(r.ok === false && r.error.code).toBe("treatment.not_found");
    expect(treatments.writes).toBe(0);
  });

  it("US-BEH-01 a foreign treatment like an unknown one, and it stays as it is (P-04)", async () => {
    const r = await call(TB);
    expect(r.ok === false && r.error.code).toBe("treatment.not_found");
    expect(row(TB)?.dueAt).toBe("2026-10-01");
    expect(treatments.writes).toBe(0);
  });

  it("US-BEH-01 a treatment of an archived specimen as specimen.archived", async () => {
    archived = [E1];
    const r = await call(T1);
    expect(r.ok === false && r.error.code).toBe("specimen.archived");
    expect(treatments.writes).toBe(0);
  });

  it("US-BEH-01 a done treatment as treatment.already_done, which keeps its record", async () => {
    const r = await call(DONE);
    expect(r.ok === false && r.error.code).toBe("treatment.already_done");
    expect(row(DONE)).toMatchObject({ done: true, doneAt: "2026-09-25", dueAt: "2026-09-20" });
  });

  it("US-BEH-01 a treatment ticked off between the look-up and the write (another device)", async () => {
    const find = treatments.find.bind(treatments);
    treatments.find = async (userId, id) => {
      const found = await find(userId, id);
      await treatments.complete(userId, id, "2026-10-02");
      return found;
    };
    const r = await call(T1);
    expect(r.ok === false && r.error.code).toBe("treatment.already_done");
    expect(row(T1)).toMatchObject({ done: true, dueAt: "2026-10-01" });
  });
});
