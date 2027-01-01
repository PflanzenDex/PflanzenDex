import type { Pool } from "pg";
import { openFixturePool } from "./kernel/index.ts";

// The fixed approved example species (FR-BES-11, US-ACC-04): a keeper may write on a species only if its account sees it,
// so a test whose writes come from other accounts uses this one (`createFixtureSpecimen`, or `createFixtureReviewedSpeciesAt()`
// in a module's test). The private example species of `fixtures.ts` stays for the tests of privacy. Like that one, it
// belongs to the fixture account, is idempotent and stays in place (`on delete restrict`).
export const FIXTURE_REVIEWED_SPECIES_ID = "00000000-0000-4000-8000-00000000fc01";
const FIXTURE_REVIEWED_OWNER = "00000000-0000-4000-8000-00000000fa02";

let fixturePool: Pool | undefined;

/**
 * Creates the approved example species (idempotent) and returns its ID. `on`: the superuser pool of the database under
 * test; the default is the suite's fixture pool. The case is created as a proposal, as a keeper does; its decision is set
 * with the case's guard switched off for this transaction (superuser only), as in `createNamedSpecies`.
 */
export async function createFixtureReviewedSpeciesAt(
  on: Pool = (fixturePool ??= openFixturePool()),
): Promise<string> {
  const client = await on.connect();
  try {
    await client.query("begin");
    await client.query("insert into account (id) values ($1) on conflict do nothing", [
      FIXTURE_REVIEWED_OWNER,
    ]);
    // The case first: the species row refers to it (as in createNamedSpecies).
    await client.query(
      `insert into review_case (account_id, object_kind, object_id, status)
       values ($1, 'species', $2, 'proposal') on conflict do nothing`,
      [FIXTURE_REVIEWED_OWNER, FIXTURE_REVIEWED_SPECIES_ID],
    );
    await client.query(
      `insert into species (id, genus, latin_name, difficulty, standard_level, light_demand_lux,
         growth_measure, etiolation_signs, success_criteria, created_by)
       values ($1, 'Fixtureus', 'Fixtureus approbatus', 1, 2, 100, 'height', 'v', 'e', 'user')
       on conflict do nothing`,
      [FIXTURE_REVIEWED_SPECIES_ID],
    );
    await client.query("set local session_replication_role = replica");
    await client.query(
      `update review_case set status = 'reviewed'
       where object_kind = 'species' and object_id = $1 and status <> 'reviewed'`,
      [FIXTURE_REVIEWED_SPECIES_ID],
    );
    await client.query("set local session_replication_role = default");
    await client.query("commit");
    return FIXTURE_REVIEWED_SPECIES_ID;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
