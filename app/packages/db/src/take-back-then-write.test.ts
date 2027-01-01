import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CareProfilePostgres, SpecimenPostgres } from "./collection/index.ts";
import { countRowsOfSpecies } from "./review-fixtures.ts";
import {
  assignRole,
  createAccountWithName,
  createNamedSpecies,
  deleteAccountsWithCatalog,
  reviewCaseIdOf,
} from "./fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "./kernel/index.ts";
import { SwapsPostgres } from "./swap/index.ts";
import { ReviewPostgres } from "./catalog/index.ts";

// US-ACC-04, FR-BES-11, P-10: an approval is taken back first, and a write that names the species comes second. The
// write is refused and leaves no row, so the creator's account can still be erased. Before the fix the species check
// asked only for a merge, so a taken-back species passed it. The other order (write first, take-back waiting for the
// write) is in take-back-lock-rls.test.ts.
let pool: Pool;
let admin: Pool; // superuser fixture pool: the species of a test and the row counts (#294)
let reviews: ReviewPostgres;
const [keeper, foreign, operator] = [randomUUID(), randomUUID(), randomUUID()];
const all = [keeper, foreign, operator];
const run = randomUUID().slice(0, 8);
let counter = 0;

/** An approved species of `keeper` (the case creator) and its review case. */
async function approved() {
  const speciesId = await createNamedSpecies(
    admin,
    keeper,
    { latin: `Abgenommen${run}${++counter} mirabilis`, german: null },
    "reviewed",
  );
  return { speciesId, caseId: await reviewCaseIdOf(speciesId) };
}

/** What the species check of the writes sees for `account`: `null` when the species is not visible to it. */
const statusSeenBy = (account: string, speciesId: string) =>
  withAccount(pool, account, (c) =>
    c.query<{ status: string | null }>("select species_status($1) as status", [speciesId]),
  ).then((r) => r.rows[0]?.status ?? null);

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  reviews = new ReviewPostgres(pool);
  await createAccountWithName(pool, keeper, `Keeper ${run}`);
  await createAccountWithName(pool, foreign, `Foreign ${run}`);
  await createAccountWithName(pool, operator, `Operator ${run}`);
  await assignRole(pool, operator, "operator");
});

afterAll(async () => {
  await deleteAccountsWithCatalog(all);
  await pool.end();
});

describe("US-ACC-04 a write after the approval was taken back is refused, and leaves no row", () => {
  it("US-ACC-04 the keeper's check sees the approved species; after the take-back a specimen create is refused, no row exists", async () => {
    const p = await approved();
    expect(await statusSeenBy(foreign, p.speciesId)).toBe("reviewed");
    expect(await reviews.takeBack(operator, p.caseId, "Quelle fehlt")).toMatchObject({
      status: "proposal",
    });
    const r = await new SpecimenPostgres(pool).create(foreign, {
      speciesId: p.speciesId,
      name: `Zu spät ${run}${counter}`,
      marker: null,
      locationId: null,
      caughtAt: null,
    });
    expect(r).toBe("species_unknown");
    expect(await countRowsOfSpecies(admin, p.speciesId)).toEqual({ specimens: 0, profiles: 0 });
  });

  it("US-ACC-04 after the take-back a care profile update is refused, no row exists", async () => {
    const p = await approved();
    await reviews.takeBack(operator, p.caseId, "Quelle fehlt");
    const r = await new CareProfilePostgres(pool).update(foreign, p.speciesId, {
      ownHints: "zu spät",
    });
    expect(r).toBe("species_unknown");
    expect(await countRowsOfSpecies(admin, p.speciesId)).toEqual({ specimens: 0, profiles: 0 });
  });

  it("US-ACC-04 after the take-back the handover refuses the received specimen, the swap stays as it was", async () => {
    const p = await approved();
    await reviews.takeBack(operator, p.caseId, "Quelle fehlt");
    // The giver is the creator: nothing of another keeper refers to the species, so the take-back went through.
    const result = await new SwapsPostgres(pool).handover(keeper, async (s) => ({
      commit: true,
      value: await s.createReceived(
        foreign,
        {
          speciesId: p.speciesId,
          name: `Übergabe ${run}${++counter}`,
          marker: null,
          locationId: null,
          caughtAt: null,
        },
        [],
      ),
    }));
    expect(result).toEqual({ refused: "species_unknown" });
    expect(await countRowsOfSpecies(admin, p.speciesId)).toEqual({ specimens: 0, profiles: 0 });
  });

  it("US-ACC-04 the creator of a taken-back species still writes on it; the other keeper is refused, the species stays visible to the creator", async () => {
    const p = await approved();
    await reviews.takeBack(operator, p.caseId, "Quelle fehlt");
    expect(await statusSeenBy(keeper, p.speciesId)).toBe("proposal");
    const own = await new SpecimenPostgres(pool).create(keeper, {
      speciesId: p.speciesId,
      name: `Eigene ${run}${++counter}`,
      marker: null,
      locationId: null,
      caughtAt: null,
    });
    expect(typeof own === "object" && own.speciesId).toBe(p.speciesId);
    expect(await statusSeenBy(foreign, p.speciesId)).toBeNull();
  });

  it("US-ACC-04 an own proposal that was never approved takes the creator's specimen, as before", async () => {
    const speciesId = await createNamedSpecies(
      admin,
      keeper,
      { latin: `Eigen${run}${++counter} proposita`, german: null },
      "proposal",
    );
    const r = await new SpecimenPostgres(pool).create(keeper, {
      speciesId,
      name: `Vorschlag ${run}${counter}`,
      marker: null,
      locationId: null,
      caughtAt: null,
    });
    expect(typeof r === "object" && r.speciesId).toBe(speciesId);
  });
});
