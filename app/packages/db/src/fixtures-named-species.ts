import { randomUUID } from "node:crypto";
import type { Pool } from "pg";

/** The review status a fixture species is created with: private (`proposal`, `rejected`) or approved (`curated`, `reviewed`). */
export type FixtureSpeciesStatus = "proposal" | "rejected" | "curated" | "reviewed";

/**
 * A species with the given names and review status, created by `owner` (AB-9: tests of foreign modules write no SQL on
 * `species` and `review_case`). It is a private proposal of the owner unless the status says it is approved; `on` is the
 * superuser pool of the database under test. The species and its review case go together with
 * `deleteAccountsWithCatalog([owner, …])`.
 *
 * The case is created as a proposal, as a keeper does; a later status is set with the guard trigger of the case switched
 * off (`session_replication_role`, superuser only), the way a reviewer's decision would. The trigger that copies the status
 * to the species row (`review_case_species_sync`) still runs, so the species row and its case agree, as in operation.
 */
export async function createNamedSpecies(
  on: Pool,
  owner: string,
  names: { readonly latin: string; readonly german: string | null },
  status: FixtureSpeciesStatus = "proposal",
): Promise<string> {
  const id = randomUUID();
  const client = await on.connect();
  try {
    await client.query("begin");
    await client.query(
      `insert into review_case (account_id, object_kind, object_id, status)
       values ($1, 'species', $2, 'proposal')`,
      [owner, id],
    );
    await client.query(
      `insert into species (id, genus, latin_name, german_name, difficulty, standard_level, light_demand_lux,
         growth_measure, etiolation_signs, success_criteria, created_by)
       values ($1, $2, $3, $4, 1, 2, 100, 'height', 'v', 'e', 'user')`,
      [id, names.latin.split(" ")[0], names.latin, names.german],
    );
    if (status !== "proposal") {
      await client.query("set local session_replication_role = replica");
      await client.query(
        "update review_case set status = $2, reason = $3 where object_kind = 'species' and object_id = $1",
        [id, status, status === "rejected" ? "Fixture" : null],
      );
      await client.query("set local session_replication_role = default");
    }
    await client.query("commit");
    return id;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
