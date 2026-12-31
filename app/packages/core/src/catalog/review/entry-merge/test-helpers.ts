// In-memory adapter for tests only; the real adapter lives in `db`.
import type { EntryMergeOutcome, EntryMergeRequest, EntryMergeStore } from "./types";

export class InMemoryEntryMerge implements EntryMergeStore {
  readonly calls: (EntryMergeRequest & { readonly userId: string })[] = [];
  outcome: EntryMergeOutcome = "merged";

  async merge(userId: string, request: EntryMergeRequest): Promise<EntryMergeOutcome> {
    this.calls.push({ ...request, userId });
    return this.outcome;
  }
}
