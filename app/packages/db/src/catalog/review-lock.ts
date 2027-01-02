import type { PoolClient } from "pg";

/**
 * The row locks of the merge of a proposal into a species (US-BES-10). Both rows are locked, in id order like the merge
 * of two entries does (US-VAR-03, migration 0048), so the two merges wait for each other instead of deadlocking, and the
 * target is read again only after the wait: a merge of entries may have closed it meanwhile.
 * `lock_failed`: the proposal row could not be locked. `target_invalid`: the target was merged away (or is not there);
 * a target that is only not approved is still refused by the database, further down.
 */
export async function lockMergePair(
  c: PoolClient,
  proposalSpeciesId: string,
  targetSpeciesId: string,
): Promise<"locked" | "lock_failed" | "target_invalid"> {
  const locked = new Set<string>();
  for (const id of [proposalSpeciesId, targetSpeciesId.toLowerCase()].sort()) {
    const r = await c.query<{ locked: boolean }>("select lock_species_for_merge($1) as locked", [
      id,
    ]);
    if (r.rows[0]?.locked === true) locked.add(id);
  }
  if (!locked.has(proposalSpeciesId)) return "lock_failed";
  const target = await c.query(
    "select 1 from species where id = $1 and review_status <> 'merged'",
    [targetSpeciesId],
  );
  return target.rowCount === 0 ? "target_invalid" : "locked";
}
