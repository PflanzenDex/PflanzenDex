import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { DecisionsPostgres, WishesPostgres } from "./index.ts";

// US-ENT-12, P-04: the decisions of one local day, per account (real PostgreSQL, `make db-up`).
let pool: Pool;
// Deliberate cross-tenant cleanup of FORCE-d tables: needs the superuser, as in the other wishlist suites.
let admin: Pool;
let wishes: WishesPostgres;
let decisions: DecisionsPostgres;
const anna = randomUUID();
const ben = randomUUID();
const DAY = "2026-12-23";

// The same fold as `wishNameKey` in core (db does not import core).
const keyOf = (name: string) =>
  [...name.normalize("NFD")]
    .filter((ch) => ch < "\u0300" || ch > "\u036f")
    .join("")
    .toLowerCase();

const base = {
  german: null,
  targetZoneId: null,
  difficulty: null,
  reasoning: null,
  imageUrl: null,
  imageSource: null,
  license: null,
};

const wish = (name: string, extra: Record<string, unknown>) => ({
  name,
  nameKey: keyOf(name),
  ...base,
  ...extra,
});

/** Fixes the creation time of a wish: the insert takes the clock of the database, the test needs the day it names. */
const createdAt = (userId: string, name: string, at: string) =>
  withAccount(pool, userId, (c) =>
    c.query("update wish set created_at = $3 where account_id = $1 and name = $2", [
      userId,
      name,
      at,
    ]),
  );

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  wishes = new WishesPostgres(pool);
  decisions = new DecisionsPostgres(pool);
  for (const id of [anna, ben])
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
});

afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [[anna, ben]]);
  await admin.end();
  await pool.end();
});

describe("US-ENT-12 the decisions of one local day in the database", () => {
  it("US-ENT-12 lists the Yes and No decisions and the wishes created on the day in the request's zone, not earlier days or other accounts (P-04)", async () => {
    // Anna: a Yes (open) and a No (discarded) of the day, and three rows that must not appear.
    await wishes.create(anna, wish("Stream Yes", { source: "discover", decidedAt: DAY }));
    await wishes.create(
      anna,
      wish("Stream No", { source: "discover", decidedAt: DAY, status: "discarded" }),
    );
    // Manual wishes created on the day: one in Berlin on the 23rd, one that is the 23rd in Berlin but still the 22nd in
    // UTC, and one of the 22nd. An earlier Discover decision and a wish created on the 20th stay out.
    await wishes.create(anna, wish("Stream Manual", { source: "manual", decidedAt: null }));
    await wishes.create(anna, wish("Stream Late", { source: "manual", decidedAt: null }));
    await wishes.create(anna, wish("Stream Old Manual", { source: "manual", decidedAt: null }));
    await wishes.create(
      anna,
      wish("Stream Earlier", { source: "discover", decidedAt: "2026-12-22" }),
    );
    await createdAt(anna, "Stream Manual", "2026-12-23T10:00:00+01:00");
    await createdAt(anna, "Stream Late", "2026-12-22T23:30:00Z");
    await createdAt(anna, "Stream Old Manual", "2026-12-22T10:00:00+01:00");
    await createdAt(anna, "Stream Earlier", "2026-12-20T10:00:00Z");
    // Ben decided the same name and added a wish on the same day: Anna does not see them, Ben sees only his own.
    await wishes.create(ben, wish("Ben Yes", { source: "discover", decidedAt: DAY }));
    await wishes.create(ben, wish("Ben Manual", { source: "manual", decidedAt: null }));
    await createdAt(ben, "Ben Manual", "2026-12-23T10:00:00+01:00");

    expect(await decisions.addedOn(anna, DAY, "Europe/Berlin")).toEqual([
      "Stream Late",
      "Stream Manual",
      "Stream No",
      "Stream Yes",
    ]);
    // The same wish is the 22nd in UTC: the zone of the request decides the day.
    expect(await decisions.addedOn(anna, DAY, "UTC")).toEqual([
      "Stream Manual",
      "Stream No",
      "Stream Yes",
    ]);
    expect(await decisions.addedOn(ben, DAY, "Europe/Berlin")).toEqual(["Ben Manual", "Ben Yes"]);
  });

  it("US-ENT-12 answers no name for a day without decisions, and a foreign account sees none of them", async () => {
    expect(await decisions.addedOn(anna, "2026-01-01", "Europe/Berlin")).toEqual([]);
    const foreign = await withAccount(pool, ben, (c) =>
      c.query("select 1 from wish where name = $1", ["Stream Yes"]),
    );
    expect(foreign.rows).toEqual([]);
    expect(await decisions.addedOn(ben, DAY, "Europe/Berlin")).not.toContain("Stream Yes");
    expect(await decisions.addedOn(anna, DAY, "Europe/Berlin")).not.toContain("Ben Manual");
  });
});
