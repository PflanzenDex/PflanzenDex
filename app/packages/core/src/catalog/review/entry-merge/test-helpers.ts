// In-memory adapter for tests only; the real adapter lives in `db`.
import type { EntryMergeOutcome, EntryMergeRequest, EntryMergeStore, MergeCounts } from "./types";

export class InMemoryEntryMerge implements EntryMergeStore {
  readonly calls: (EntryMergeRequest & { readonly userId: string })[] = [];
  outcome: EntryMergeOutcome = "merged";
  totals: MergeCounts = { specimens: 3, careProfiles: 1, wishes: 2 };

  async counts(): Promise<MergeCounts> {
    return this.totals;
  }

  async merge(userId: string, request: EntryMergeRequest): Promise<EntryMergeOutcome> {
    this.calls.push({ ...request, userId });
    return this.outcome;
  }
}
