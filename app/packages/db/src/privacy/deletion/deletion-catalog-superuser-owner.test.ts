import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  assignRole,
  createAccountWithName,
  createSuperuserOwnerDatabase,
  type SuperuserOwnerDatabase,
} from "../../fixtures.ts";
import { CorrectionPostgres } from "../../catalog/index.ts";
import { correctionsOf, needleHits, provenanceOf } from "../../erasure-catalog-fixtures.ts";
import { createCatalogContributions } from "../../erasure-fixtures.ts";
import { AccountDeletionPostgres } from "./deletion.ts";

// US-ACC-04 US-BES-16 (issue 3332): the erasure of one keeper in a database owned by a superuser, where row security
// does not stop the erase function. Only the erased keeper's reason is neutralised; another keeper's accepted correction,
// its citation and its open correction with their reasons stay, and the reviewer account stays.
let db: SuperuserOwnerDatabase;
let pool: Pool;
let corrections: CorrectionPostgres;
let deletions: AccountDeletionPostgres;
const run = randomUUID().slice(0, 8);
const NOW = new Date();
const gone = randomUUID(); // the keeper who is deleted
const living = randomUUID(); // a keeper who stays, with an accepted and an open correction
const reviewer = randomUUID();
const species = randomUUID();
const REASON = {
  gone: `erased reason ${run}`,
  livingAccepted: `living reason ${run}`,
  livingOpen: `living open reason ${run}`,
};
const VALUE = { gone: `Gone value ${run}`, living: `Living value ${run}` };
let idGoneAccepted: string;
let idLivingAccepted: string;
let idLivingOpen: string;

/** The id of a stored correction; throws when the proposal was refused. */
function idOf(r: Awaited<ReturnType<CorrectionPostgres["create"]>>): string {
  if (!("id" in r)) throw new Error("the correction was not stored");
  return r.id;
}

beforeAll(async () => {
  db = await createSuperuserOwnerDatabase("erasecat");
  pool = db.pool;
  corrections = new CorrectionPostgres(pool);
  deletions = new AccountDeletionPostgres(pool);
  await createAccountWithName(pool, gone, `Gone ${run}`);
  await createAccountWithName(pool, living, `Living ${run}`);
  await createAccountWithName(pool, reviewer, `Reviewer ${run}`);
  await assignRole(pool, reviewer, "reviewer");
  // A curated species that the corrections can be accepted on, and a proposal species the test does not use.
  await createCatalogContributions(pool, living, { shared: species, proposal: randomUUID() });

  idGoneAccepted = idOf(
    await corrections.create(gone, {
      speciesId: species,
      field: "germanName",
      proposedValue: VALUE.gone,
      reason: REASON.gone,
      source: null,
    }),
  );
  await corrections.accept(reviewer, idGoneAccepted);
  idLivingAccepted = idOf(
    await corrections.create(living, {
      speciesId: species,
      field: "germanName",
      proposedValue: VALUE.living,
      reason: REASON.livingAccepted,
      source: null,
    }),
  );
  await corrections.accept(reviewer, idLivingAccepted);
  idLivingOpen = idOf(
    await corrections.create(living, {
      speciesId: species,
      field: "familyLatin",
      proposedValue: `Open family ${run}`,
      reason: REASON.livingOpen,
      source: null,
    }),
  );

  await deletions.request(gone, new Date(NOW.getTime() + 7 * 86_400_000));
  await pool.query(
    `update account_deletion set requested_at = now() - interval '8 days', due_at = now() - interval '1 day'
      where account_id = $1`,
    [gone],
  );
  expect(await deletions.erase(gone, NOW)).toEqual({ subject: null });
});

afterAll(async () => {
  await db.drop();
});

describe("US-BES-16 erasing one keeper, superuser owner (#907): only the erased keeper's reason is neutralised", () => {
  it("US-BES-16 the erased keeper's accepted value keeps its value and gets the citation 'keeper correction'", async () => {
    const rows = await provenanceOf(pool, species, "german_name");
    expect(rows.find((p) => p.value === VALUE.gone)).toMatchObject({
      citation: "keeper correction",
    });
  });

  it("US-BES-14 US-BES-16 another keeper's accepted value keeps its value and its own reason as the citation", async () => {
    const rows = await provenanceOf(pool, species, "german_name");
    expect(rows.find((p) => p.value === VALUE.living)).toMatchObject({
      citation: `keeper correction: ${REASON.livingAccepted}`,
    });
  });

  it("US-ACC-04 another keeper's corrections and their reasons stay; the erased keeper has none left", async () => {
    const remaining = await correctionsOf(pool, living);
    expect(remaining.map((c) => [c.id, c.status, c.reason]).sort()).toEqual(
      [
        [idLivingAccepted, "accepted", REASON.livingAccepted],
        [idLivingOpen, "open", REASON.livingOpen],
      ].sort(),
    );
    expect(await correctionsOf(pool, gone)).toEqual([]);
  });

  it("US-BES-16 the erased keeper's reason is in no row of the database", async () => {
    expect(await needleHits(pool, [REASON.gone])).toEqual([]);
  });

  it("US-ACC-04 the reviewer who accepted the corrections stays with the account row", async () => {
    const r = await pool.query<{ n: string }>(
      "select count(*)::text as n from account where id = $1",
      [reviewer],
    );
    expect(r.rows[0]?.n).toBe("1");
  });
});
