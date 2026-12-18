// Start of the versioned seeds (US-BES-12): run after the schema migrations by the migrate one-shot. The composition root
// of the seeds: it knows the account module (the operator account) and the catalog module (the runner); the kernel does
// not (AB-11), so the migrate CLI calls this file.
import type { Pool } from "pg";
import { ensureOperatorAccount } from "./account/index.ts";
import { applyCatalogSeeds, catalogSeedsEnabled, type SeedReport } from "./catalog/index.ts";

// The test databases make their operator account the same way; the catalog module reaches the account module only through this file (AB-8, AB-9).
export { ensureOperatorAccount };

/** The subject of the operator account that holds the seed values (`catalog-load` is the one of the load script). */
export const SEED_OPERATOR_SUBJECT = "catalog-seeds";

/** The calendar day of `now` in the local timezone (date-and-timezone rule: never the UTC day). */
export function localDay(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Applies the seed folder unless `CATALOG_SEED=off`; returns null when skipped. Needs the owner connection: the operator
 * account gets its role there, the seeds run as that account under the row rules.
 */
export async function startSeeds(
  pool: Pool,
  dir: string,
  env: { readonly CATALOG_SEED?: string },
  now: Date = new Date(),
): Promise<SeedReport[] | null> {
  if (!catalogSeedsEnabled(env.CATALOG_SEED)) return null;
  const operator = await ensureOperatorAccount(pool, SEED_OPERATOR_SUBJECT);
  return applyCatalogSeeds(pool, dir, operator, localDay(now));
}
