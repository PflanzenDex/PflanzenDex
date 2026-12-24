import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAccountWithName, deleteAccountsWithCatalog } from "../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { SwapPushDaysPostgres } from "./swap-notice-push.ts";

// US-SOZ-12 (issue 3015) on real PostgreSQL (`make db-up`): the day log of the swap notice cap. One row per giver and
// requester keeps the local day of the last push. The giver reads and writes its own rows only (P-04); the erasure of the
// requester removes the records of her pushes (cascade, US-ACC-04).

let pool: Pool;
let admin: Pool; // superuser fixture pool: observes the rows across accounts
let days: SwapPushDaysPostgres;
const accounts: string[] = [];

async function account(name: string): Promise<string> {
  const id = randomUUID();
  accounts.push(id);
  await createAccountWithName(pool, id, name);
  return id;
}

async function rowsOf(giver: string): Promise<number> {
  const r = await admin.query<{ n: number }>(
    "select count(*)::int as n from swap_notice_push where account_id = $1",
    [giver],
  );
  return r.rows[0]?.n ?? 0;
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  days = new SwapPushDaysPostgres(pool);
});
afterAll(async () => {
  await deleteAccountsWithCatalog(accounts);
  await pool.end();
  await admin.end();
});

describe("US-SOZ-12 the day log of the swap notice cap", () => {
  it("US-SOZ-12 a push is recorded for its local day: the requester counts as pushed on that day only", async () => {
    const giver = await account("Gerd");
    const requester = await account("Anna");
    await days.recordPush(giver, [requester], "2026-10-10");
    expect(await days.pushedTo(giver, "2026-10-10")).toEqual([requester]);
    expect(await days.pushedTo(giver, "2026-10-11")).toEqual([]);
  });

  it("US-SOZ-12 one row per giver and requester: a later push moves the day and adds no row", async () => {
    const giver = await account("Gerd");
    const requester = await account("Anna");
    await days.recordPush(giver, [requester], "2026-10-10");
    await days.recordPush(giver, [requester], "2026-10-11");
    expect(await rowsOf(giver)).toBe(1);
    expect(await days.pushedTo(giver, "2026-10-11")).toEqual([requester]);
    expect(await days.pushedTo(giver, "2026-10-10")).toEqual([]);
  });

  it("US-SOZ-12 each requester has her own day: a push to one leaves another requester free to be pushed", async () => {
    const giver = await account("Gerd");
    const anna = await account("Anna");
    const ben = await account("Ben");
    await days.recordPush(giver, [anna], "2026-10-10");
    expect(await days.pushedTo(giver, "2026-10-10")).toEqual([anna]);
    expect(await days.pushedTo(giver, "2026-10-10")).not.toContain(ben);
  });

  it("US-SOZ-12 the day log is the giver's: the requester reads none of it and cannot write it (P-04)", async () => {
    const giver = await account("Gerd");
    const requester = await account("Anna");
    await days.recordPush(giver, [requester], "2026-10-10");
    const seen = await withAccount(pool, requester, (c) =>
      c.query("select * from swap_notice_push"),
    );
    expect(seen.rows).toEqual([]);
    expect(await days.pushedTo(requester, "2026-10-10")).toEqual([]);
    await expect(
      withAccount(pool, requester, (c) =>
        c.query(
          "insert into swap_notice_push (account_id, other_id, pushed_on) values ($1, $2, '2026-10-10')",
          [giver, requester],
        ),
      ),
    ).rejects.toThrow();
    expect(await rowsOf(giver)).toBe(1);
  });

  it("US-SOZ-12 the erasure of the requester removes the records of her pushes (cascade, US-ACC-04)", async () => {
    const giver = await account("Gerd");
    const requester = await account("Anna");
    await days.recordPush(giver, [requester], "2026-10-10");
    await admin.query("delete from account where id = $1", [requester]);
    expect(await rowsOf(giver)).toBe(0);
  });
});
