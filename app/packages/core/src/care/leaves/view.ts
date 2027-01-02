// The leaf log of one plant (US-WAC-07): derived on every read, never stored (P-01). The leaves come newest first; the
// count and the comparison are computed from them.
import type { SpecimenStore } from "../../collection";
import { isId } from "../../kernel";
import { compareLeaves } from "./comparison";
import type { LeafLogView, LeafStore } from "./types";

export interface LeafLogDependencies {
  readonly leaves: Pick<LeafStore, "list">;
  readonly specimens: Pick<SpecimenStore, "find">;
  /** Whether the keeper switched the leaf log off (US-ONB-09). */
  readonly keeperOff: (userId: string) => Promise<boolean>;
}

/**
 * The leaves of one plant of the keeper (US-WAC-07). A foreign or unknown plant gives `null`, so the answer looks the
 * same for both (P-04). With the keeper switch off the view still holds the logged leaves, flagged `keeperOff`: they are
 * recorded facts and stay readable; only writes are refused (P-12, P-10, US-ONB-09).
 */
export async function leafLogView(
  deps: LeafLogDependencies,
  userId: string,
  specimenId: string,
): Promise<LeafLogView | null> {
  if (!isId(specimenId)) return null;
  const specimen = await deps.specimens.find(userId, specimenId.toLowerCase());
  if (!specimen) return null;
  const keeperOff = await deps.keeperOff(userId);
  const leaves = await deps.leaves.list(userId, specimen.id);
  return {
    specimenId: specimen.id,
    keeperOff,
    count: leaves.length,
    comparison: compareLeaves(leaves),
    leaves,
  };
}
