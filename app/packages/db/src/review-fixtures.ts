import type { Pool, PoolClient } from "pg";
import { withAccount } from "./kernel/index.ts";

// Fixtures of the review tables (US-BES-10) that the tests of other modules need. Kept apart from fixtures.ts, which is
// at its line limit; like erasure-fixtures.ts, a root file may touch any table.

/** Specimens and care profiles of a species that the connection's row rules show (AB-9: the catalog test reads no `specimen` itself). */
export async function countRowsOfSpecies(
  c: Pool | PoolClient,
  speciesId: string,
): Promise<{ specimens: number; profiles: number }> {
  const s = await c.query<{ n: string }>(
    "select count(*) as n from specimen where species_id = $1",
    [speciesId],
  );
  const p = await c.query<{ n: string }>(
    "select count(*) as n from care_profile where species_id = $1",
    [speciesId],
  );
  return { specimens: Number(s.rows[0]?.n), profiles: Number(p.rows[0]?.n) };
}

/** A care profile of `speciesId` for the account, for the take-back count (AB-9: no SQL on `care_profile` in the test). */
export async function createFixtureCareProfileOf(
  pool: Pool,
  account: string,
  speciesId: string,
): Promise<void> {
  await withAccount(pool, account, (c) =>
    c.query(
      "insert into care_profile (account_id, species_id, watering_growth_days) values ($1, $2, 7)",
      [account, speciesId],
    ),
  );
}

/** A decision-log row of a take-back (US-BES-10, DM-BES-10), written as the fixture owner. */
export async function createFixtureTakeBackLog(
  admin: Pool,
  accountId: string,
  caseId: string,
  decidedBy: string,
): Promise<void> {
  await admin.query(
    `insert into review_decision (account_id, case_id, decision, reason, decided_by)
       values ($1, $2, 'approval_taken_back', 'Quelle fehlt', $3)`,
    [accountId, caseId, decidedBy],
  );
}

/** Removes fixture accounts and, with them, their decision-log rows (ON DELETE CASCADE). */
export async function removeFixtureAccounts(admin: Pool, accountIds: string[]): Promise<void> {
  await admin.query("delete from account where id = any($1::uuid[])", [accountIds]);
}
