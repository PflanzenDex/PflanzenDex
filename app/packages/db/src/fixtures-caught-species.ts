import type { Pool } from "pg";
import { SpeciesPostgres } from "./catalog/index.ts";
import { CAUGHT_SPECIES, SpecimenPostgres } from "./collection/index.ts";

// Test helpers for the filter `uncaught` of the species search (AB-9, AB-12): a catalog test composes the port of the
// module `collection` and writes no SQL on `specimen` itself.

/** The species store of the catalog with the port `CaughtSpecies` of the collection, as the API composes it. */
export const speciesWithCaught = (pool: Pool) => new SpeciesPostgres(pool, CAUGHT_SPECIES);

/** Archives a specimen of the account: its species is no longer caught. */
export async function archiveFixtureSpecimen(
  pool: Pool,
  account: string,
  specimenId: string,
): Promise<void> {
  const archived = await new SpecimenPostgres(pool).archive(
    account,
    specimenId,
    "verkauft",
    "2026-10-02",
  );
  if (archived === null) throw new Error("The fixture specimen was not found");
}
