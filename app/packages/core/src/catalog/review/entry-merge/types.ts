// Ports of the merge of two approved entries of one line (US-VAR-03). The adapter in `db` runs the merge in one
// transaction; each module re-points its own tables there (AB-9).

/** Texts the database writes into rows of keepers while it moves them; `core` owns them, no German lives in SQL. */
export interface MergeWording {
  /** The marker a moved specimen gets when it needs one (US-BES-03). */
  readonly marker: string;
  /** The reason of an open correction that the remaining entry already has. */
  readonly duplicateCorrection: string;
}

export interface EntryMergeRequest {
  readonly fromId: string;
  readonly intoId: string;
  readonly wording: MergeWording;
}

/** `refused`: the database sees entries that cannot be merged. `conflict`: a write of the same moment got in the way. */
export type EntryMergeOutcome = "merged" | "refused" | "conflict";

export interface EntryMergeStore {
  /** All or nothing: whatever the outcome other than `merged`, nothing has moved. */
  merge(userId: string, request: EntryMergeRequest): Promise<EntryMergeOutcome>;
}
