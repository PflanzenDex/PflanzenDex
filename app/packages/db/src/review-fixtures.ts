import type { Pool } from "pg";

// Fixtures of the review tables (US-BES-10) that the tests of other modules need. Kept apart from fixtures.ts, which is
// at its line limit; like erasure-fixtures.ts, a root file may touch any table.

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
