import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SpecimenPostgres } from "../collection/index.ts";
import { createFixtureReviewedSpeciesAt } from "../fixtures.ts";
import { migrate, withAccount, openOwnerPool, openFixturePool } from "../kernel/index.ts";
import { TreatmentsPostgres } from "./index.ts";

// US-BEH-01, DM-BEH-01, P-04: treatments per account (real PostgreSQL, `make db-up`).
let pool: Pool;
// Deliberate cross-tenant cleanup/observation of FORCE-d tables: needs the superuser, the suite owner is under row security (#294).
let admin: Pool;
let treatments: TreatmentsPostgres;
const anna = randomUUID();
const ben = randomUUID();
let specimenAnna = "";
let specimenBen = "";
let species = "";
const values = (extra: Record<string, unknown> = {}) => ({
  specimenId: specimenAnna,
  reason: "Wollläuse",
  agent: null,
  dueAt: "2026-10-10",
  courseId: null,
  ...extra,
});

async function specimen(account: string, name: string): Promise<string> {
  const z = await new SpecimenPostgres(pool).create(account, {
    speciesId: species,
    name,
    marker: null,
    locationId: null,
    caughtAt: null,
  });
  if (typeof z === "string") throw new Error(z);
  return z.id;
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  species = await createFixtureReviewedSpeciesAt();
  treatments = new TreatmentsPostgres(pool);
  for (const id of [anna, ben])
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  specimenAnna = await specimen(anna, "Anna Pflanze");
  specimenBen = await specimen(ben, "Ben Pflanze");
});
afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [[anna, ben]]);
  await admin.end();
  await pool.end();
});

describe("US-BEH-01 treatments in the database", () => {
  it("stores reason, agent, date and course, open and without a done date", async () => {
    const course = randomUUID();
    const r = await treatments.createMany(anna, [
      values({ agent: "Neemöl", courseId: course }),
      values({ dueAt: "2026-10-17", courseId: course }),
    ]);
    expect(r).toMatchObject([
      {
        specimenId: specimenAnna,
        reason: "Wollläuse",
        agent: "Neemöl",
        dueAt: "2026-10-10",
        done: false,
        doneAt: null,
        courseId: course,
      },
      { agent: null, dueAt: "2026-10-17", courseId: course },
    ]);
  });

  it("the date stays the stored calendar date, independent of the server's time zone (NFR-08)", async () => {
    const before = process.env["TZ"];
    process.env["TZ"] = "Pacific/Kiritimati";
    try {
      const e = await specimen(anna, "Zeitzone");
      const r = await treatments.createMany(anna, [values({ specimenId: e, dueAt: "2026-01-01" })]);
      expect(r).toMatchObject([{ dueAt: "2026-01-01" }]);
      expect((await treatments.open(anna, [e])).get(e)).toMatchObject([{ dueAt: "2026-01-01" }]);
    } finally {
      if (before === undefined) delete process.env["TZ"];
      else process.env["TZ"] = before;
    }
  });

  it("all or nothing: one foreign specimen in the list writes none (P-04)", async () => {
    const e = await specimen(anna, "Alles oder nichts");
    expect(
      await treatments.createMany(anna, [
        values({ specimenId: e }),
        values({ specimenId: specimenBen }),
      ]),
    ).toBe("specimen_unknown");
    expect((await treatments.open(anna, [e])).size).toBe(0);
    expect((await treatments.open(ben, [specimenBen])).size).toBe(0);
  });

  it("values outside the limits fail already in the database", async () => {
    for (const extra of [{ reason: "" }, { reason: "x".repeat(201) }, { agent: "" }])
      await expect(treatments.createMany(anna, [values(extra)])).rejects.toThrow();
  });

  it("deleting the account takes its treatments along", async () => {
    const account = randomUUID();
    await withAccount(pool, account, (c) =>
      c.query("insert into account (id) values ($1)", [account]),
    );
    const ex = await specimen(account, "Weg");
    await treatments.createMany(account, [values({ specimenId: ex })]);
    await admin.query("delete from account where id = $1", [account]);
    const r = await admin.query("select 1 from treatment where specimen_id = $1", [ex]);
    expect(r.rowCount).toBe(0);
  });
});

describe("US-BEH-01 open treatments per specimen (for the cards, US-BES-06)", () => {
  it("returns only open treatments, earliest first, grouped by specimen; one query for all IDs", async () => {
    const a = await specimen(anna, "Offen A");
    const b = await specimen(anna, "Offen B");
    const none = await specimen(anna, "Ohne");
    await treatments.createMany(anna, [
      values({ specimenId: a, dueAt: "2026-10-20", reason: "später" }),
      values({ specimenId: a, dueAt: "2026-10-05", reason: "früher" }),
      values({ specimenId: b, dueAt: "2026-10-07" }),
    ]);
    await admin.query(
      "update treatment set done = true, done_at = '2026-10-04' where reason = 'früher'",
    );
    const r = await treatments.open(anna, [a, b, none]);
    expect([...r.keys()].sort()).toEqual([a, b].sort());
    expect(r.get(a)?.map((t) => t.reason)).toEqual(["später"]);
    expect(r.get(b)).toHaveLength(1);
    expect((await treatments.open(anna, [])).size).toBe(0);
  });

  it("tenant: Ben asks for Anna's specimen and gets nothing; Anna does not see Ben's treatment", async () => {
    const e = await specimen(anna, "Anna's open");
    await treatments.createMany(anna, [values({ specimenId: e })]);
    await treatments.createMany(ben, [values({ specimenId: specimenBen })]);
    expect((await treatments.open(ben, [e])).size).toBe(0);
    expect((await treatments.open(anna, [specimenBen])).size).toBe(0);
    expect((await treatments.open(ben, [specimenBen])).size).toBe(1);
  });

  it("a done treatment needs its done date and the other way round (FR-BEH-03)", async () => {
    await expect(
      admin.query("update treatment set done = true where specimen_id = $1", [specimenAnna]),
    ).rejects.toThrow();
  });
});

describe("US-BEH-03 ticking off in the database", () => {
  async function open(account: string, specimenId: string, dueAt = "2026-10-10") {
    const r = await treatments.createMany(account, [values({ specimenId, dueAt })]);
    if (typeof r === "string") throw new Error(r);
    return (r[0] as { id: string }).id;
  }

  it("US-BEH-03 sets done and the done date in one statement and returns the row", async () => {
    const id = await open(anna, specimenAnna);
    expect(await treatments.complete(anna, id, "2026-10-03")).toMatchObject({
      id,
      done: true,
      doneAt: "2026-10-03",
      dueAt: "2026-10-10",
    });
    expect(await treatments.find(anna, id)).toMatchObject({ done: true, doneAt: "2026-10-03" });
  });

  it("US-BEH-03 the second call (second device) changes nothing and keeps the first done date", async () => {
    const id = await open(anna, specimenAnna);
    const first = await treatments.complete(anna, id, "2026-10-03");
    const again = await treatments.complete(anna, id, "2026-10-09");
    // The same row again: only the flag says that this call changed nothing (US-QS-32).
    expect(again).toEqual({ ...(typeof first === "string" ? {} : first), changed: false });
    expect(await treatments.find(anna, id)).toMatchObject({ doneAt: "2026-10-03" });
  });

  it("US-BEH-03 the done date is the stored calendar date, independent of the server's time zone (NFR-08)", async () => {
    const before = process.env["TZ"];
    process.env["TZ"] = "Pacific/Kiritimati";
    try {
      const id = await open(anna, specimenAnna);
      expect(await treatments.complete(anna, id, "2026-01-01")).toMatchObject({
        doneAt: "2026-01-01",
      });
    } finally {
      if (before === undefined) delete process.env["TZ"];
      else process.env["TZ"] = before;
    }
  });

  it("US-BEH-03 tenant: a foreign or unknown ID is unknown and stays untouched (P-04)", async () => {
    const id = await open(ben, specimenBen);
    expect(await treatments.complete(anna, id, "2026-10-03")).toBe("unknown");
    expect(await treatments.find(anna, id)).toBeNull();
    expect(await treatments.find(ben, id)).toMatchObject({ done: false, doneAt: null });
    expect(await treatments.complete(anna, randomUUID(), "2026-10-03")).toBe("unknown");
  });

  it("US-BEH-03 the history lists the done treatments of one specimen, latest done date first, no open ones", async () => {
    const e = await specimen(anna, "Verlauf");
    const a = await open(anna, e, "2026-10-01");
    const b = await open(anna, e, "2026-10-08");
    await open(anna, e, "2026-10-15");
    await treatments.complete(anna, a, "2026-10-02");
    await treatments.complete(anna, b, "2026-10-09");
    expect((await treatments.done(anna, e)).map((t) => t.id)).toEqual([b, a]);
    expect((await treatments.open(anna, [e])).get(e)).toHaveLength(1);
  });

  it("US-BEH-03 tenant: Ben's history of Anna's specimen is empty (P-04)", async () => {
    const e = await specimen(anna, "Privat");
    await treatments.complete(anna, await open(anna, e), "2026-10-03");
    expect(await treatments.done(ben, e)).toEqual([]);
    expect(await treatments.done(anna, e)).toHaveLength(1);
  });
});

describe("NFR-12 open and the latest done treatment per specimen", () => {
  it("NFR-12 openAndLastDone is what open and done give per specimen; foreign and unknown IDs are missing", async () => {
    const a = await specimen(anna, "Zuletzt A");
    const b = await specimen(anna, "Zuletzt B");
    const none = await specimen(anna, "Zuletzt ohne");
    const made = await treatments.createMany(anna, [
      values({ specimenId: a, dueAt: "2026-10-01", reason: "alt" }),
      values({ specimenId: a, dueAt: "2026-10-02", reason: "neu" }),
      values({ specimenId: b, dueAt: "2026-10-03", reason: "einzig" }),
      values({ specimenId: b, dueAt: "2026-10-04", reason: "offen" }),
    ]);
    if (made === "specimen_unknown") throw new Error("seed");
    const [alt, neu, einzig] = made;
    await treatments.complete(anna, alt?.id ?? "", "2026-10-04");
    await treatments.complete(anna, neu?.id ?? "", "2026-10-09");
    await treatments.complete(anna, einzig?.id ?? "", "2026-10-05");
    await treatments.createMany(anna, [
      values({ specimenId: a, dueAt: "2026-10-30", reason: "offen A" }),
    ]);
    const { open, lastDone } = await treatments.openAndLastDone(anna, [a, b, none]);
    expect(lastDone.get(a)?.reason).toBe("neu");
    expect(lastDone.get(b)?.reason).toBe("einzig");
    expect(lastDone.has(none)).toBe(false);
    for (const id of [a, b]) expect(lastDone.get(id)).toEqual((await treatments.done(anna, id))[0]);
    expect(open.get(a)).toEqual(await treatments.open(anna, [a]).then((m) => m.get(a)));
    expect(open.get(a)?.map((t) => t.reason)).toEqual(["offen A"]);
    expect(open.get(b)?.map((t) => t.reason)).toEqual(["offen"]);
    const foreign = await treatments.openAndLastDone(ben, [a, b]);
    expect(foreign.open.size + foreign.lastDone.size).toBe(0);
    expect(await treatments.openAndLastDone(anna, [])).toEqual({
      open: new Map(),
      lastDone: new Map(),
    });
  });

  it("NFR-12 openAndLastDone needs one statement for any number of specimens", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) {
      const id = await specimen(anna, `Zaehl T ${i} ${randomUUID()}`);
      const made = await treatments.createMany(anna, [values({ specimenId: id })]);
      if (made === "specimen_unknown") throw new Error("seed");
      await treatments.complete(anna, made[0]?.id ?? "", "2026-10-06");
      ids.push(id);
    }
    let statements = 0;
    const counted = new Proxy(pool, {
      get(target, prop) {
        if (prop === "connect")
          return async () => {
            const c = await target.connect();
            return new Proxy(c, {
              get(client, p) {
                const v = Reflect.get(client, p, client) as unknown;
                if (p !== "query") return typeof v === "function" ? v.bind(client) : v;
                return (...a: unknown[]) => (
                  statements++,
                  (v as (...x: unknown[]) => unknown).apply(client, a)
                );
              },
            });
          };
        const v = Reflect.get(target, prop, target) as unknown;
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
    const few = await new TreatmentsPostgres(counted).openAndLastDone(anna, ids.slice(0, 2));
    const afterFew = statements;
    statements = 0;
    const many = await new TreatmentsPostgres(counted).openAndLastDone(anna, ids);
    expect(few.lastDone.size).toBe(2);
    expect(many.lastDone.size).toBe(6);
    expect(statements).toBe(afterFew);
  });
});

describe("NFR-12 done treatments of many specimens in one read", () => {
  async function ticked(account: string, specimenId: string, dueAt: string, doneAt: string) {
    const r = await treatments.createMany(account, [values({ specimenId, dueAt })]);
    if (typeof r === "string") throw new Error(r);
    const id = (r[0] as { id: string }).id;
    await treatments.complete(account, id, doneAt);
    return id;
  }

  it("NFR-12 returns per specimen what done returns, in the same order; open treatments and specimens without done ones are missing", async () => {
    const a = await specimen(anna, "Erledigt viele A");
    const b = await specimen(anna, "Erledigt viele B");
    const none = await specimen(anna, "Erledigt viele ohne");
    await ticked(anna, a, "2026-10-01", "2026-10-02");
    await ticked(anna, a, "2026-10-08", "2026-10-09");
    await treatments.createMany(anna, [values({ specimenId: a, dueAt: "2026-10-15" })]);
    await ticked(anna, b, "2026-10-03", "2026-10-04");
    const many = await treatments.doneMany(anna, [a, b, none]);
    expect([...many.keys()].sort()).toEqual([a, b].sort());
    expect(many.get(a)).toEqual(await treatments.done(anna, a));
    expect(many.get(b)).toEqual(await treatments.done(anna, b));
    expect(many.get(a)?.map((t) => t.dueAt)).toEqual(["2026-10-08", "2026-10-01"]);
    expect(many.get(a)?.every((t) => t.done)).toBe(true);
  });

  it("NFR-12 P-04 another account gets nothing for these specimens; without IDs no query is sent", async () => {
    const e = await specimen(anna, "Erledigt viele fremd");
    await ticked(anna, e, "2026-10-01", "2026-10-02");
    expect(await treatments.doneMany(ben, [e])).toEqual(new Map());
    expect((await treatments.doneMany(anna, [e])).get(e)).toHaveLength(1);
    const connect = vi.spyOn(pool, "connect");
    try {
      expect((await treatments.doneMany(anna, [])).size).toBe(0);
      expect(connect).not.toHaveBeenCalled();
    } finally {
      connect.mockRestore();
    }
  });
});

describe("US-QS-32 undo of Erledigt in the database", () => {
  it("US-QS-32 reopens a ticked-off treatment: done and its date clear together, an open one comes back unchanged", async () => {
    const a = await specimen(anna, "Wieder offen DB");
    const created = await treatments.createMany(anna, [
      values({ specimenId: a, dueAt: "2026-10-12" }),
    ]);
    const id = typeof created === "string" ? "" : (created[0]?.id ?? "");
    await treatments.complete(anna, id, "2026-10-03");
    expect(await treatments.reopen(anna, id, "2026-10-03")).toMatchObject({
      id,
      done: false,
      doneAt: null,
    });
    expect(await treatments.reopen(anna, id, "2026-10-03")).toMatchObject({
      id,
      done: false,
      doneAt: null,
    });
    expect(await treatments.open(anna, [a])).toEqual(
      new Map([[a, [expect.objectContaining({ id })]]]),
    );
  });

  it("US-QS-32 P-04 another account's treatment is unknown to reopen and stays done", async () => {
    const b = await specimen(anna, "Fremd erledigt DB");
    const created = await treatments.createMany(anna, [
      values({ specimenId: b, dueAt: "2026-10-13" }),
    ]);
    const id = typeof created === "string" ? "" : (created[0]?.id ?? "");
    await treatments.complete(anna, id, "2026-10-03");
    expect(await treatments.reopen(ben, id, "2026-10-03")).toBe("unknown");
    expect(await treatments.find(anna, id)).toMatchObject({ done: true, doneAt: "2026-10-03" });
  });

  it("US-QS-32 an unknown id is unknown", async () => {
    expect(await treatments.reopen(anna, randomUUID(), "2026-10-03")).toBe("unknown");
  });
});

describe("US-QS-32 undo of Erledigt: the store is the check", () => {
  it("US-QS-32 a repeat tick-off reports changed false, the first one changed true", async () => {
    const a = await specimen(anna, "Changed DB");
    const created = await treatments.createMany(anna, [
      values({ specimenId: a, dueAt: "2026-10-14" }),
    ]);
    const id = typeof created === "string" ? "" : (created[0]?.id ?? "");
    expect(await treatments.complete(anna, id, "2026-10-03")).toMatchObject({ id, changed: true });
    expect(await treatments.complete(anna, id, "2026-10-09")).toMatchObject({
      id,
      changed: false,
      doneAt: "2026-10-03",
    });
  });

  it("US-QS-32 a tick-off of another day is not reopenable and stays done (the row is the check)", async () => {
    const a = await specimen(anna, "Anderer Tag DB");
    const created = await treatments.createMany(anna, [
      values({ specimenId: a, dueAt: "2026-10-15" }),
    ]);
    const id = typeof created === "string" ? "" : (created[0]?.id ?? "");
    await treatments.complete(anna, id, "2026-10-03");
    expect(await treatments.reopen(anna, id, "2026-10-02")).toBe("not_reopenable");
    expect(await treatments.find(anna, id)).toMatchObject({ done: true, doneAt: "2026-10-03" });
    expect(await treatments.reopen(anna, id, "2026-10-03")).toMatchObject({
      done: false,
      doneAt: null,
    });
  });
});

/** Plans two dates of one course for a new plant of Anna and returns their IDs, the earlier one first. */
async function course(name: string): Promise<[string, string]> {
  const a = await specimen(anna, name);
  const courseId = randomUUID();
  const created = await treatments.createMany(anna, [
    values({ specimenId: a, dueAt: "2026-11-01", courseId }),
    values({ specimenId: a, dueAt: "2026-11-08", courseId }),
  ]);
  if (typeof created === "string") throw new Error(created);
  return [created[0]?.id ?? "", created[1]?.id ?? ""];
}

describe("US-BEH-01 move the date and delete one planned treatment in the database", () => {
  it("US-BEH-01 moves only this date of a course", async () => {
    const [first, second] = await course("Verschieben DB");
    expect(await treatments.reschedule(anna, first, "2026-11-03")).toMatchObject({
      id: first,
      dueAt: "2026-11-03",
      done: false,
    });
    expect(await treatments.find(anna, second)).toMatchObject({ dueAt: "2026-11-08" });
  });

  it("US-BEH-01 deletes only this date of a course", async () => {
    const [first, second] = await course("Löschen DB");
    expect(await treatments.remove(anna, first)).toBe("removed");
    expect(await treatments.find(anna, first)).toBeNull();
    expect(await treatments.find(anna, second)).toMatchObject({ id: second });
    expect(await treatments.remove(anna, first)).toBe("unknown");
  });

  it("US-BEH-01 a ticked-off treatment is neither moved nor deleted", async () => {
    const [first] = await course("Erledigt DB");
    await treatments.complete(anna, first, "2026-11-01");
    expect(await treatments.reschedule(anna, first, "2026-11-20")).toBe("done");
    expect(await treatments.remove(anna, first)).toBe("done");
    expect(await treatments.find(anna, first)).toMatchObject({ done: true, dueAt: "2026-11-01" });
  });

  it("US-BEH-01 P-04 another account neither moves nor deletes: both look unknown", async () => {
    const [first] = await course("Fremd DB");
    expect(await treatments.reschedule(ben, first, "2026-11-20")).toBe("unknown");
    expect(await treatments.remove(ben, first)).toBe("unknown");
    expect(await treatments.find(anna, first)).toMatchObject({ dueAt: "2026-11-01" });
    await treatments.complete(anna, first, "2026-11-01");
    // A done one of another account looks unknown too: its state does not leak.
    expect(await treatments.reschedule(ben, first, "2026-11-20")).toBe("unknown");
    expect(await treatments.remove(ben, first)).toBe("unknown");
  });
});

describe("US-KI-14 the named treatments of an account", () => {
  it("US-KI-14 P-04 finds own open and done treatments by id; a foreign or unknown id is missing", async () => {
    const made = async (account: string, specimenId: string) => {
      const r = await treatments.createMany(account, [values({ specimenId })]);
      return typeof r === "string" ? "" : (r[0]?.id ?? "");
    };
    const open = await made(anna, specimenAnna);
    const done = await made(anna, specimenAnna);
    const foreign = await made(ben, specimenBen);
    await treatments.complete(anna, done, "2026-10-11");
    const found = await treatments.findMany(anna, [open, done, foreign, randomUUID()]);
    expect(new Map(found.map((t) => [t.id, t.doneAt]))).toEqual(
      new Map([
        [open, null],
        [done, "2026-10-11"],
      ]),
    );
    expect(await treatments.findMany(anna, [])).toEqual([]);
  });
});
