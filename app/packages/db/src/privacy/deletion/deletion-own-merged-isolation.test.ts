import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mergeTargetPorts, speciesCount } from "../../erasure-merge-target-fixtures.ts";
import type { MergeTargetPorts } from "../../erasure-merge-target-fixtures.ts";
import { approvedSpecies, proposeSpecies } from "../../erasure-merge-target-setup.ts";
import type { Proposal } from "../../erasure-merge-target-setup.ts";
import { assignRole, createAccountWithName } from "../../fixtures.ts";
import { createFileDatabase, migrate, openPool, withAccount } from "../../kernel/index.ts";

// US-ACC-04 (assumption, issue 3369): the row rule that lets the table owner see a keeper's own merged proposal during that
// keeper's erasure (migration 0041). Two keepers with a merged proposal each, one approved species (visible to all). The
// rule shows a merged species only to the owner role, only while app.erasing names the account that owns the case, and never
// to the application role.
let created: Awaited<ReturnType<typeof createFileDatabase>>;
let owner: Pool;
let admin: Pool;
let ports: MergeTargetPorts;
const [keeperA, keeperB, keeperC, operator] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const run = randomUUID()
  .replace(/[0-9-]/g, "")
  .slice(0, 8);
let target: Proposal;
let ownMerged: Proposal;
let otherMerged: Proposal;

/** The species ids of one transaction of the table owner, with app.account_id set and app.erasing set when given. */
async function asOwner(
  accountId: string,
  erasing: string | null,
  ids: string[],
): Promise<string[]> {
  const client: PoolClient = await owner.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.account_id', $1, true)", [accountId]);
    if (erasing !== null)
      await client.query("select set_config('app.erasing', $1, true)", [erasing]);
    const r = await client.query<{ id: string }>(
      "select id from public.species where id = any($1::uuid[]) order by id",
      [ids],
    );
    await client.query("commit");
    return r.rows.map((row) => row.id);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

const sorted = (ids: string[]) => [...ids].sort();

beforeAll(async () => {
  created = await createFileDatabase("acc3369iso");
  owner = openPool(created.ownerUrl);
  owner.on("error", () => undefined);
  admin = openPool(created.fixtureUrl, true);
  admin.on("error", () => undefined);
  await migrate(owner);
  ports = mergeTargetPorts(owner);
  for (const id of [keeperA, keeperB, keeperC, operator])
    await createAccountWithName(owner, id, `Account ${run} ${id.slice(0, 4)}`);
  await assignRole(owner, operator, "operator");

  target = await approvedSpecies({ ports, admin, operator }, keeperA, `Accisol ziel${run}`);
  ownMerged = await proposeSpecies(ports, admin, keeperB, `Accisol dublette${run}`);
  otherMerged = await proposeSpecies(ports, admin, keeperC, `Accisol fremd${run}`);
  for (const p of [ownMerged, otherMerged]) {
    const merged = await ports.reviews.merge(operator, p.caseId, target.speciesId);
    if (merged === null || typeof merged === "string") throw new Error(String(merged));
  }
}, 120_000);

afterAll(async () => {
  await Promise.all([owner?.end(), admin?.end()]);
  await created?.drop();
});

describe("US-ACC-04 the owner role sees a keeper's merged proposal only during that keeper's erasure (issue 3369)", () => {
  // A function: the species exist only after beforeAll has run, not when this describe is collected.
  const all = (): string[] => [target.speciesId, ownMerged.speciesId, otherMerged.speciesId];

  it("US-ACC-04 during the erasure of B the owner role sees B's own merged proposal and the approved species, not C's merged species", async () => {
    expect(await asOwner(keeperB, keeperB, all())).toEqual(
      sorted([target.speciesId, ownMerged.speciesId]),
    );
  });

  it("US-ACC-04 outside an erasure, with no erasure switch, the owner role sees no merged species", async () => {
    expect(await asOwner(keeperB, null, all())).toEqual([target.speciesId]);
  });

  it("US-ACC-04 an erasure switch naming another account shows nothing new to the owner role", async () => {
    expect(await asOwner(keeperB, keeperC, all())).toEqual([target.speciesId]);
    expect(await asOwner(keeperC, keeperB, all())).toEqual([target.speciesId]);
  });

  it("US-ACC-04 during the erasure of C the owner role sees C's own merged species, never B's", async () => {
    expect(await asOwner(keeperC, keeperC, all())).toEqual(
      sorted([target.speciesId, otherMerged.speciesId]),
    );
  });

  it("US-ACC-04 the new policy is a permissive SELECT policy that names the owner role only", async () => {
    const r = await owner.query<{ roles: string[]; cmd: string; permissive: string }>(
      `select roles::text[] as roles, cmd, permissive from pg_policies
        where schemaname = 'public' and tablename = 'species' and policyname = 'erasure_own_merged'`,
    );
    expect(r.rows[0]).toMatchObject({ cmd: "SELECT", permissive: "PERMISSIVE" });
    expect(r.rows[0]?.roles).toHaveLength(1);
    expect(r.rows[0]?.roles).not.toContain("pflanzendex_app");
    expect(r.rows[0]?.roles).not.toContain("public");
  });
});

describe("US-ACC-04 the application role gains nothing from the erasure switch (issue 3369)", () => {
  it("US-ACC-04 a request of B, even one that sets the erasure switch to B's account, does not see B's merged proposal", async () => {
    const ids = await withAccount(owner, keeperB, async (client) => {
      await client.query("select set_config('app.erasing', $1, true)", [keeperB]);
      const r = await client.query<{ id: string }>(
        "select id from public.species where id = any($1::uuid[]) order by id",
        [[target.speciesId, ownMerged.speciesId, otherMerged.speciesId]],
      );
      return r.rows.map((row) => row.id);
    });
    expect(ids).toEqual([target.speciesId]);
  });

  it("US-ACC-04 the application role has no right to delete a species, so it cannot delete B's merged proposal even with the erasure switch set", async () => {
    const attempt = withAccount(owner, keeperB, async (client) => {
      await client.query("select set_config('app.erasing', $1, true)", [keeperB]);
      await client.query("delete from public.species where id = $1", [ownMerged.speciesId]);
    });
    await expect(attempt).rejects.toThrow("permission denied for table species");
    expect(await speciesCount(admin, ownMerged.speciesId)).toBe(1);
  });
});
