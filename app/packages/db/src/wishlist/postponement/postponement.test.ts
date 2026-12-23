import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../../kernel/index.ts";
import { PostponementsPostgres, WishesPostgres } from "../index.ts";

// US-ENT-12, DM-ENT-02, P-04: the postponements of the stack and what they count, per account (real PostgreSQL,
// `make db-up`). Every account here is new, and every creation time is set, so the tests do not depend on the clock.
let pool: Pool;
// Deliberate cross-tenant cleanup of FORCE-d tables: needs the superuser, as in the other wishlist suites.
let admin: Pool;
let wishes: WishesPostgres;
let postponements: PostponementsPostgres;
const created: string[] = [];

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

/** Fixes the creation time of a wish: the insert takes the clock of the database, the test needs the moment it names. */
const createdAt = (userId: string, name: string, at: string) =>
  withAccount(pool, userId, (c) =>
    c.query("update wish set created_at = $3 where account_id = $1 and name = $2", [
      userId,
      name,
      at,
    ]),
  );

/** A new account, so that no other test's decisions or postponements count. */
async function newAccount(): Promise<string> {
  const id = randomUUID();
  created.push(id);
  await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  return id;
}

/** A Discover decision (Yes, or No as a discarded wish) created at `at`. */
async function decision(userId: string, name: string, at: string, choice: "yes" | "no") {
  await wishes.create(
    userId,
    wish(name, {
      source: "discover",
      decidedAt: at.slice(0, 10),
      status: choice === "yes" ? "wishlist" : "discarded",
    }),
  );
  await createdAt(userId, name, at);
}

const postpone = (userId: string, name: string, at: string) =>
  postponements.postpone(userId, { name, nameKey: keyOf(name), at: new Date(at) });

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  wishes = new WishesPostgres(pool);
  postponements = new PostponementsPostgres(pool);
});

afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [created]);
  await admin.end();
  await pool.end();
});

describe("US-ENT-12 the postponements of the stack in the database", () => {
  it("US-ENT-12 keeps one record per species: a second Später counts it up and moves its moment", async () => {
    const anna = await newAccount();
    await postpone(anna, "Ficus lyrata", "2026-12-20T10:00:00Z");
    await postpone(anna, "Ficus lyrata", "2026-12-21T11:00:00Z");
    await postpone(anna, "Ficus lyrata", "2026-12-22T12:00:00Z");
    const list = await postponements.postponed(anna);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: "Ficus lyrata", times: 3, since: 0 });
    expect(list[0]?.postponedAt.toISOString()).toBe("2026-12-22T12:00:00.000Z");
  });

  it("US-ENT-12 since counts the Yes and No decisions and the other Laters stored after the Später, and no earlier one", async () => {
    const anna = await newAccount();
    await postpone(anna, "Ficus lyrata", "2026-12-20T10:00:00Z");
    await decision(anna, "Ficus Before", "2026-12-19T10:00:00Z", "yes");
    await decision(anna, "Ficus Yes", "2026-12-21T10:00:00Z", "yes");
    await decision(anna, "Ficus No", "2026-12-22T10:00:00Z", "no");
    // A manual wish is no decision of the stack, so it does not count.
    await wishes.create(anna, wish("Ficus Manual", { source: "manual", decidedAt: null }));
    await createdAt(anna, "Ficus Manual", "2026-12-22T11:00:00Z");
    await postpone(anna, "Monstera deliciosa", "2026-12-21T09:00:00Z");

    const list = await postponements.postponed(anna);
    expect(list.map((p) => p.name)).toEqual(["Monstera deliciosa", "Ficus lyrata"]);
    expect(list.find((p) => p.name === "Ficus lyrata")?.since).toBe(3);
    expect(list.find((p) => p.name === "Monstera deliciosa")?.since).toBe(2);
  });

  it("US-ENT-12 equal moments count nothing against each other: a decision at the same moment is not counted, one a second later is", async () => {
    const anna = await newAccount();
    await postpone(anna, "Tie First", "2026-12-20T10:00:00Z");
    await postpone(anna, "Tie Second", "2026-12-20T10:00:00Z");
    await decision(anna, "Tie Same", "2026-12-20T10:00:00Z", "yes");
    await decision(anna, "Tie Later", "2026-12-20T10:00:01Z", "no");

    const list = await postponements.postponed(anna);
    expect(list.map((p) => p.name).sort()).toEqual(["Tie First", "Tie Second"]);
    expect(list.map((p) => p.since)).toEqual([1, 1]);
  });

  it("US-ENT-12 lists the last Yes and No decisions newest first, at most the limit, and no manual wish", async () => {
    const anna = await newAccount();
    await decision(anna, "Rec Oldest", "2026-12-20T10:00:00Z", "yes");
    await decision(anna, "Rec Middle", "2026-12-21T10:00:00Z", "yes");
    await decision(anna, "Rec Newest", "2026-12-22T10:00:00Z", "no");
    await wishes.create(anna, wish("Rec Manual", { source: "manual", decidedAt: null }));
    await createdAt(anna, "Rec Manual", "2026-12-23T10:00:00Z");

    expect(await postponements.recentDecisions(anna, 2)).toEqual(["Rec Newest", "Rec Middle"]);
    expect(await postponements.recentDecisions(anna, 10)).toEqual([
      "Rec Newest",
      "Rec Middle",
      "Rec Oldest",
    ]);
  });

  it("US-ENT-12 a foreign account sees none of the postponements and decisions of this one (P-04)", async () => {
    const anna = await newAccount();
    const ben = await newAccount();
    await postpone(anna, "Ficus lyrata", "2026-12-20T10:00:00Z");
    await decision(anna, "Anna Yes", "2026-12-21T10:00:00Z", "yes");

    expect(await postponements.postponed(ben)).toEqual([]);
    expect(await postponements.recentDecisions(ben, 10)).toEqual([]);
    // Ben's own Später is his own record, and Anna's decision after it does not count for Ben.
    await postpone(ben, "Ficus lyrata", "2026-12-20T08:00:00Z");
    const benList = await postponements.postponed(ben);
    expect(benList).toEqual([
      expect.objectContaining({ name: "Ficus lyrata", times: 1, since: 0 }),
    ]);
  });
});
