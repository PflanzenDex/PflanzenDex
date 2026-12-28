import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";

/**
 * The latest day of a log per specimen, read as the account of the caller (P-04). `sql` takes the specimen ids as `$1`
 * and answers `"specimenId"` and `date` as text (NFR-08); specimens without an entry are absent (P-08).
 */
export async function latestDates(
  pool: Pool,
  userId: string,
  sql: string,
  specimenIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const found = await withAccount(pool, userId, (c) =>
    c.query<{ specimenId: string; date: string }>(sql, [specimenIds]),
  );
  return new Map(found.rows.map((z) => [z.specimenId, z.date] as const));
}
