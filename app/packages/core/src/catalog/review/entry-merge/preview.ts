// What the reviewer sees before the merge (US-VAR-03): both entries and how much moves. A read, so a plain function.
import { appError, failed, ok, shape, type Result } from "../../../kernel";
import type { Species, SpeciesStore } from "../../species";
import type { ReviewStore } from "../../types";
import { pairFields } from "./merge-entries";
import { mergeRefusal } from "./rules";
import type { EntryMergeStore, MergeCounts } from "./types";

/** One of the two entries, as the catalog shows it to everybody. */
export interface MergeEntry {
  readonly id: string;
  readonly latinName: string;
  readonly germanName: string | null;
  readonly tradeNames: readonly string[];
  /** The Latin name of the species the entry is linked to; `null` when it has none. */
  readonly speciesName: string | null;
}

export interface MergePreview {
  readonly from: MergeEntry;
  readonly into: MergeEntry;
  /** Numbers across all accounts, never whose rows they are (P-05). */
  readonly counts: MergeCounts;
}

export interface MergeStores {
  readonly reviews: ReviewStore;
  readonly species: SpeciesStore;
  readonly entries: EntryMergeStore;
}

const pairSchema = shape(pairFields);

const toEntry = (s: Species): MergeEntry => ({
  id: s.id,
  latinName: s.latinName,
  germanName: s.germanName,
  tradeNames: s.tradeNames ?? [],
  speciesName: s.parentSpecies?.latinName ?? null,
});

export async function catalogMergePreview(
  { reviews, species, entries }: MergeStores,
  userId: string | null,
  input: unknown,
): Promise<Result<MergePreview>> {
  if (userId === null) return failed(appError("access.not_signed_in"));
  if ((await reviews.roles(userId)).length === 0) return failed(appError("access.denied"));
  const pair = pairSchema(input);
  if (!pair.ok) return pair;
  const { fromId, intoId } = pair.value;
  const from = await species.find(userId, fromId);
  const into = await species.find(userId, intoId);
  const refusal = mergeRefusal(from, into);
  if (refusal || !from || !into) return failed(appError(refusal ?? "review.entry_not_mergeable"));
  const counts = await entries.counts(userId, fromId, intoId);
  return ok({ from: toEntry(from), into: toEntry(into), counts });
}
