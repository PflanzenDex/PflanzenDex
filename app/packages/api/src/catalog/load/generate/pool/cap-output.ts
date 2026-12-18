// The output of the pool cap (US-POK-02, round 5): the log line of the run and the cut-off file. The rule itself is in cap.ts.
import type { PoolRun } from "./cap.ts";

/** The log line of the pool: the species kept and cut (the unit of the limit), then the names that go on. */
export function poolLine(pool: PoolRun): string {
  return (
    `pool: ${pool.keptSpecies} species kept (limit ${pool.limit} counted, ` +
    `${pool.startDuplicates} start-list duplicates outside the count), ${pool.cut.length} species cut; ` +
    `${pool.kept.length} names go on to names and cultivars`
  );
}

/** The cut-off file: every species the limit kept out, with its rank and sources, for the later batches (P-10). */
export function cutOffDocument(pool: PoolRun): Omit<PoolRun, "kept"> {
  return {
    limit: pool.limit,
    eligible: pool.eligible,
    startDuplicates: pool.startDuplicates,
    keptSpecies: pool.keptSpecies,
    tiers: pool.tiers,
    cut: pool.cut,
  };
}
