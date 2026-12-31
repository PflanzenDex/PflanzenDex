import type { PoolClient } from "pg";

/** The two approved cultivar entries of a merge: the one that leaves the catalog and the one that remains. */
export interface EntryPair {
  readonly fromSpeciesId: string;
  readonly intoSpeciesId: string;
}

/** Same shape as `MergeWording` in `core`: the texts that the merge writes into keeper data. */
export interface EntryWording {
  /** Marker for a plant that needs one to stay unique (DM-BES-03). */
  readonly marker: string;
  /** Reason of a correction that the remaining entry already has open. */
  readonly duplicateCorrection: string;
}

/**
 * Port `EntryRepointer` (ADR 0003, US-VAR-03): a module that holds references to catalog entries moves those of every
 * account from a merged cultivar entry to the remaining one. It runs in the transaction of the merge on `client`, after
 * the catalog merged the entries, so everything moves or nothing does. The client runs as the application role of the
 * reviewer: an implementation reaches other accounts only through its own `security definer` function, which checks the
 * reviewer again and answers nothing about keepers, not even a number (P-05).
 */
export interface EntryRepointer {
  /** Name of the kind of reference (`specimen`, `wish`, ...). */
  readonly kind: string;
  repoint(client: PoolClient, pair: EntryPair, wording: EntryWording): Promise<void>;
}
