import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SpecimenPostgres } from "../collection/index.ts";
import { createFixtureReviewedSpeciesAt } from "../fixtures.ts";
import { migrate, withAccount, openOwnerPool, openFixturePool } from "../kernel/index.ts";
import { MeasurementsPostgres } from "./index.ts";

// US-WAC-01, DM-WAC-01, P-04: Messungen je Konto (echte PostgreSQL, `make db-up`).
let pool: Pool;
// Deliberate cross-tenant cleanup/observation of FORCE-d tables: needs the superuser, the suite owner is under row security (#294).
let admin: Pool;
let measurements: MeasurementsPostgres;
const anna = randomUUID();
const ben = randomUUID();
let specimenAnna = "";
let specimenBen = "";
let species = "";
const values = (extra: Record<string, unknown> = {}) => ({
  specimenId: specimenAnna,
  date: "2026-10-03",
  value: 12.5,
  quality: "healthy" as const,
  note: null,
  ratedBy: "keeper" as const,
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
  measurements = new MeasurementsPostgres(pool);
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

describe("US-WAC-01 measurements in the database", () => {
  it("stores and reads back number, quality, note and date", async () => {
    const z = await measurements.create(
      anna,
      values({ value: 14.5, quality: "etiolated", note: "gestreckt" }),
    );
    expect(z).toMatchObject({
      specimenId: specimenAnna,
      date: "2026-10-03",
      value: 14.5,
      quality: "etiolated",
      note: "gestreckt",
      ratedBy: "keeper",
    });
    expect(await measurements.list(anna, specimenAnna)).toContainEqual(z);
  });

  it("US-WAC-02 the database takes the third quality conspicuous, for a new measurement and for an assessment", async () => {
    const e = await specimen(anna, "Auffaellig");
    const z = await measurements.create(
      anna,
      values({ specimenId: e, quality: "conspicuous", note: "Braune Stellen" }),
    );
    if (typeof z === "string") throw new Error(z);
    expect(z).toMatchObject({ quality: "conspicuous", note: "Braune Stellen" });
    expect((await measurements.lastFor(anna, [e])).get(e)?.quality).toBe("conspicuous");
    const other = await measurements.create(anna, values({ specimenId: e }));
    if (typeof other === "string") throw new Error(other);
    const rating = { quality: "conspicuous", note: null, ratedBy: "ai_adopted" } as const;
    expect(await measurements.assess(anna, other.id, rating)).toBe(true);
    expect((await measurements.get(anna, other.id))?.quality).toBe("conspicuous");
  });

  it("the date stays the stored calendar date, independent of the server's time zone (NFR-08)", async () => {
    const before = process.env["TZ"];
    process.env["TZ"] = "Pacific/Kiritimati";
    try {
      const z = await measurements.create(anna, values({ date: "2026-01-01" }));
      expect(z).toMatchObject({ date: "2026-01-01" });
      expect(await measurements.list(anna, specimenAnna)).toContainEqual(z);
    } finally {
      if (before === undefined) delete process.env["TZ"];
      else process.env["TZ"] = before;
    }
  });

  it("returns newest first: by date, with the same date the one recorded last", async () => {
    const ex = await specimen(anna, "Reihenfolge");
    await measurements.create(anna, values({ specimenId: ex, date: "2026-09-01", value: 10 }));
    await measurements.create(anna, values({ specimenId: ex, date: "2026-10-01", value: 20 }));
    await measurements.create(anna, values({ specimenId: ex, date: "2026-10-01", value: 21 }));
    expect((await measurements.list(anna, ex)).map((m) => m.value)).toEqual([21, 20, 10]);
  });

  it("an account creates no measurement on a foreign specimen and sees no foreign ones (P-04)", async () => {
    expect(await measurements.create(anna, values({ specimenId: specimenBen }))).toBe(
      "specimen_unknown",
    );
    expect(await measurements.create(ben, values({ specimenId: specimenBen }))).toMatchObject({
      specimenId: specimenBen,
    });
    expect(await measurements.list(anna, specimenBen)).toEqual([]);
    expect(await measurements.list(ben, specimenAnna)).toEqual([]);
  });

  it("US-WAC-06 finds the measurement of a day (the last recorded) and sets its photo", async () => {
    const ex = await specimen(anna, "Foto");
    await measurements.create(anna, values({ specimenId: ex, date: "2026-10-05", value: 1 }));
    const second = await measurements.create(
      anna,
      values({ specimenId: ex, date: "2026-10-05", value: 2 }),
    );
    if (typeof second === "string") throw new Error(second);
    expect(await measurements.findOnDate(anna, ex, "2026-10-06")).toBeNull();
    expect(await measurements.findOnDate(anna, ex, "2026-10-05")).toMatchObject({
      id: second.id,
      photo: null,
    });
    expect(await measurements.setPhoto(anna, second.id, "foto-1.webp")).toBe(true);
    expect((await measurements.findOnDate(anna, ex, "2026-10-05"))?.photo).toBe("foto-1.webp");
  });

  it("US-KI-14 FR-KI-12 without 'replace' a photo is set only where none is", async () => {
    const z = await measurements.create(anna, values({ date: "2026-10-09" }));
    if (typeof z === "string") throw new Error(z);
    const set = (name: string, replace: boolean) =>
      measurements.setPhoto(anna, z.id, name, { replace });
    expect(await set("a.webp", false)).toBe(true);
    expect(await set("b.webp", false)).toBe(false);
    expect((await measurements.get(anna, z.id))?.photo).toBe("a.webp");
    expect(await set("c.webp", true)).toBe(true);
    expect((await measurements.get(anna, z.id))?.photo).toBe("c.webp");
  });

  it("US-KI-09 issue 3410 getMany reads the own measurements by id; a foreign one is missing (P-04)", async () => {
    const z = await measurements.create(anna, values({ date: "2026-10-09" }));
    if (typeof z === "string") throw new Error(z);
    expect(await measurements.getMany(anna, [z.id, randomUUID()])).toEqual([z]);
    expect(await measurements.getMany(ben, [z.id])).toEqual([]);
  });

  it("US-WAC-06 a foreign account neither finds nor changes a measurement's photo (P-04)", async () => {
    const z = await measurements.create(anna, values({ date: "2026-10-07" }));
    if (typeof z === "string") throw new Error(z);
    expect(await measurements.findOnDate(ben, specimenAnna, "2026-10-07")).toBeNull();
    expect(await measurements.setPhoto(ben, z.id, "fremd.webp")).toBe(false);
    expect((await measurements.findOnDate(anna, specimenAnna, "2026-10-07"))?.photo).toBeNull();
  });

  it("NFR-12 US-WAC-06 the database accepts only valid WebP photo names, a stored JPEG name is refused", async () => {
    const z = await measurements.create(anna, values({ date: "2026-10-08" }));
    if (typeof z === "string") throw new Error(z);
    await expect(measurements.setPhoto(anna, z.id, "../x.webp")).rejects.toThrow(
      /measurement_photo_check/,
    );
    await expect(measurements.setPhoto(anna, z.id, "old-jpeg.jpg")).rejects.toThrow(
      /measurement_photo_check/,
    );
  });

  it("values outside the limits fail already in the database", async () => {
    for (const extra of [{ value: -0.5 }, { value: 10_001 }, { quality: "super" }, { note: "" }])
      await expect(measurements.create(anna, values(extra))).rejects.toThrow();
  });

  it("deleting the account takes its measurements along", async () => {
    const account = randomUUID();
    await withAccount(pool, account, (c) =>
      c.query("insert into account (id) values ($1)", [account]),
    );
    const ex = await specimen(account, "Weg");
    await measurements.create(account, values({ specimenId: ex }));
    await admin.query("delete from account where id = $1", [account]);
    const r = await admin.query("select 1 from measurement where specimen_id = $1", [ex]);
    expect(r.rowCount).toBe(0);
  });
});

describe("US-WAC-01 last measurement per specimen (for the cards, US-BES-06)", () => {
  it("returns the latest measurement per specimen; with the same date the one recorded last", async () => {
    const e = await specimen(anna, "Last plant");
    await measurements.create(anna, values({ specimenId: e, date: "2026-09-01", value: 8 }));
    await measurements.create(anna, values({ specimenId: e, date: "2026-10-02", value: 9 }));
    await measurements.create(
      anna,
      values({ specimenId: e, date: "2026-10-02", value: 9.5, quality: "etiolated" }),
    );
    const r = await measurements.lastFor(anna, [e]);
    expect(r.size).toBe(1);
    expect(r.get(e)).toMatchObject({ date: "2026-10-02", value: 9.5, quality: "etiolated" });
  });

  it("a specimen without a measurement is missing; without IDs the answer is empty", async () => {
    const empty = await specimen(anna, "Without measurement");
    expect((await measurements.lastFor(anna, [empty])).size).toBe(0);
    expect((await measurements.lastFor(anna, [])).size).toBe(0);
  });

  it("tenant: Ben asks for Anna's specimen and gets nothing; Anna does not see Ben's measurement", async () => {
    const e = await specimen(anna, "Anna's last");
    await measurements.create(anna, values({ specimenId: e }));
    await measurements.create(ben, values({ specimenId: specimenBen }));
    expect((await measurements.lastFor(ben, [e])).size).toBe(0);
    expect((await measurements.lastFor(anna, [specimenBen])).size).toBe(0);
    expect((await measurements.lastFor(ben, [specimenBen])).size).toBe(1);
  });
});

describe("US-WAC-05 the most recent photo per specimen", () => {
  it("names the newest measurement that has a photo, even if the last measurement has none", async () => {
    const e = await specimen(anna, "Foto neuestes");
    const old = await measurements.create(anna, values({ specimenId: e, date: "2026-09-01" }));
    const mid = await measurements.create(anna, values({ specimenId: e, date: "2026-09-15" }));
    await measurements.create(anna, values({ specimenId: e, date: "2026-10-01" }));
    if (typeof old === "string" || typeof mid === "string") throw new Error("fixture");
    await measurements.setPhoto(anna, old.id, "a.webp");
    await measurements.setPhoto(anna, mid.id, "b.webp");
    const r = await measurements.lastPhotoFor(anna, [e]);
    expect(r.get(e)).toEqual({ id: mid.id, date: "2026-09-15", photo: "b.webp" });
  });

  it("NFR-12 US-WAC-06 a replaced photo is named by its new object, so its address changes", async () => {
    const e = await specimen(anna, "Foto ersetzt");
    const m = await measurements.create(anna, values({ specimenId: e, date: "2026-09-15" }));
    if (typeof m === "string") throw new Error(m);
    await measurements.setPhoto(anna, m.id, "first.webp");
    expect((await measurements.lastPhotoFor(anna, [e])).get(e)?.photo).toBe("first.webp");
    await measurements.setPhoto(anna, m.id, "second.webp");
    expect((await measurements.lastPhotoFor(anna, [e])).get(e)).toEqual({
      id: m.id,
      date: "2026-09-15",
      photo: "second.webp",
    });
  });

  it("a specimen without a photo is missing; without IDs the answer is empty", async () => {
    const e = await specimen(anna, "Ohne Foto");
    await measurements.create(anna, values({ specimenId: e }));
    expect((await measurements.lastPhotoFor(anna, [e])).size).toBe(0);
    expect((await measurements.lastPhotoFor(anna, [])).size).toBe(0);
  });

  it("tenant: Ben asks for Anna's specimen and gets nothing (P-04)", async () => {
    const e = await specimen(anna, "Foto fremd");
    const m = await measurements.create(anna, values({ specimenId: e }));
    if (typeof m === "string") throw new Error(m);
    await measurements.setPhoto(anna, m.id, "c.webp");
    expect((await measurements.lastPhotoFor(ben, [e])).size).toBe(0);
    expect((await measurements.lastPhotoFor(anna, [e])).size).toBe(1);
  });
});

describe("US-WAC-02 quality of a measurement in the database", () => {
  it("a measurement written without quality (imported legacy data) reads back as healthy", async () => {
    const ex = await specimen(anna, "Altdaten");
    await withAccount(pool, anna, (c) =>
      c.query(
        "insert into measurement (account_id, specimen_id, date, value) values ($1, $2, '2025-06-01', 8)",
        [anna, ex],
      ),
    );
    expect(await measurements.list(anna, ex)).toEqual([
      expect.objectContaining({ date: "2025-06-01", value: 8, quality: "healthy" }),
    ]);
  });

  it("an explicit empty quality is refused, so no measurement is left without one", async () => {
    const ex = await specimen(anna, "Ohne Qualität");
    await expect(
      withAccount(pool, anna, (c) =>
        c.query(
          "insert into measurement (account_id, specimen_id, date, value, quality) values ($1, $2, '2025-06-01', 8, null)",
          [anna, ex],
        ),
      ),
    ).rejects.toThrow();
    expect(await measurements.list(anna, ex)).toEqual([]);
  });
});

describe("US-KI-04 assess a measurement in the database", () => {
  it("US-KI-04 reads one measurement by id and sets quality, note and who rated, the value stays", async () => {
    const z = await measurements.create(anna, values({ date: "2026-10-04" }));
    if (z === "specimen_unknown") throw new Error("setup");
    expect(await measurements.get(anna, z.id)).toMatchObject({ id: z.id, value: 12.5 });
    expect(
      await measurements.assess(anna, z.id, {
        quality: "etiolated",
        note: "Streckt sich.",
        ratedBy: "ai_adopted",
      }),
    ).toBe(true);
    expect(await measurements.get(anna, z.id)).toMatchObject({
      quality: "etiolated",
      note: "Streckt sich.",
      ratedBy: "ai_adopted",
      value: 12.5,
    });
  });

  it("US-KI-04 P-04 a foreign measurement is neither read nor assessed", async () => {
    const z = await measurements.create(anna, values({ date: "2026-10-05" }));
    if (z === "specimen_unknown") throw new Error("setup");
    expect(await measurements.get(ben, z.id)).toBeNull();
    expect(
      await measurements.assess(ben, z.id, { quality: "etiolated", note: null, ratedBy: "keeper" }),
    ).toBe(false);
    expect((await measurements.get(anna, z.id))?.quality).toBe("healthy");
  });
});

describe("NFR-12 measurements of many specimens in one read", () => {
  it("NFR-12 returns per specimen what list returns, in the same order; specimens without measurements are missing", async () => {
    const a = await specimen(anna, "Viele A");
    const b = await specimen(anna, "Viele B");
    const none = await specimen(anna, "Viele ohne");
    await measurements.create(anna, values({ specimenId: a, date: "2026-09-01", value: 8 }));
    await measurements.create(anna, values({ specimenId: a, date: "2026-10-01", value: 20 }));
    await measurements.create(anna, values({ specimenId: a, date: "2026-10-01", value: 21 }));
    await measurements.create(anna, values({ specimenId: b, date: "2026-10-02", value: 5 }));
    const many = await measurements.listMany(anna, [a, b, none]);
    expect([...many.keys()].sort()).toEqual([a, b].sort());
    expect(many.get(a)).toEqual(await measurements.list(anna, a));
    expect(many.get(b)).toEqual(await measurements.list(anna, b));
    expect(many.get(a)?.map((m) => m.value)).toEqual([21, 20, 8]);
  });

  it("NFR-12 P-04 another account gets nothing for these specimens; without IDs no query is sent", async () => {
    const e = await specimen(anna, "Viele fremd");
    await measurements.create(anna, values({ specimenId: e }));
    expect(await measurements.listMany(ben, [e])).toEqual(new Map());
    expect((await measurements.listMany(anna, [e])).get(e)).toHaveLength(1);
    const connect = vi.spyOn(pool, "connect");
    try {
      expect((await measurements.listMany(anna, [])).size).toBe(0);
      expect(connect).not.toHaveBeenCalled();
    } finally {
      connect.mockRestore();
    }
  });
});

// US-BES-06 summary: the measured specimens of the account, one aggregate; activity is checked by the caller (P-04).
describe("US-BES-06 summary: measured specimens of the account (database)", () => {
  it("US-BES-06 the distinct IDs of the specimens with a measurement; archived ones are listed, foreign ones are not", async () => {
    const mine = randomUUID();
    const quiet = randomUUID();
    for (const id of [mine, quiet])
      await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
    try {
      expect(await measurements.measuredSpecimenIds(mine)).toEqual([]);
      const plant = await specimen(mine, "Gemessen");
      await measurements.create(mine, values({ specimenId: plant, date: "2026-10-01" }));
      await measurements.create(mine, values({ specimenId: plant, date: "2026-10-02" }));
      expect(await measurements.measuredSpecimenIds(mine)).toEqual([plant]);
      await new SpecimenPostgres(pool).archive(mine, plant, "verkauft", "2026-10-02");
      expect(await measurements.measuredSpecimenIds(mine)).toEqual([plant]);
      const foreign = await specimen(anna, "Fremd gemessen");
      await measurements.create(anna, values({ specimenId: foreign, date: "2026-10-01" }));
      expect(await measurements.measuredSpecimenIds(quiet)).toEqual([]);
    } finally {
      await admin.query("delete from account where id = any($1)", [[mine, quiet]]);
    }
  });
});
