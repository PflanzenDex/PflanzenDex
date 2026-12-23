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
  it("US-ENT-12 lists the Yes and No decisions of the day of the account, not manual wishes, later days or other accounts (P-04)", async () => {
    // Anna: a Yes (open) and a No (discarded) of the day, and three rows that must not appear.
    await wishes.create(anna, wish("Stream Yes", { source: "discover", decidedAt: DAY }));
    await wishes.create(
      anna,
      wish("Stream No", { source: "discover", decidedAt: DAY, status: "discarded" }),
    );
    await wishes.create(anna, wish("Stream Manual", { source: "manual", decidedAt: null }));
    await wishes.create(
      anna,
      wish("Stream Earlier", { source: "discover", decidedAt: "2026-12-22" }),
    );
    // Ben decided the same name on the same day: Anna does not see it, Ben sees only his own.
    await wishes.create(ben, wish("Ben Yes", { source: "discover", decidedAt: DAY }));

    expect(await decisions.decidedOn(anna, DAY)).toEqual(["Stream No", "Stream Yes"]);
    expect(await decisions.decidedOn(ben, DAY)).toEqual(["Ben Yes"]);
  });

  it("US-ENT-12 answers no name for a day without decisions, and a foreign account sees none of them", async () => {
    expect(await decisions.decidedOn(anna, "2026-01-01")).toEqual([]);
    const foreign = await withAccount(pool, ben, (c) =>
      c.query("select 1 from wish where name = $1", ["Stream Yes"]),
    );
    expect(foreign.rows).toEqual([]);
    expect(await decisions.decidedOn(ben, DAY)).not.toContain("Stream Yes");
  });
});
