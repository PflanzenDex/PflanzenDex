// The earlier rejections of a proposal (US-BES-10, Q-166, US-VAR-01). Kept apart from types.ts, which stays under the line limit.
import type { SpeciesValues } from "../species/types";

/**
 * An earlier rejection of a proposal that the creator proposed again (US-BES-10, Q-166): the rejected values and the
 * reason, kept as history (P-10). The decider is never part of it (P-05).
 */
export interface Reproposal {
  readonly caseId: string;
  /** The reason the reviewer gave for the rejection. */
  readonly reason: string;
  /** ISO timestamp (UTC) of the repropose that took the proposal back to the queue. */
  readonly decidedAt: string;
  /** The values as they were when they were rejected. */
  readonly previous: SpeciesValues;
  /** The trade names the proposal had then (US-VAR-01); a rename clears their sources, but the names stay. */
  readonly previousTradeNames: readonly string[];
}
