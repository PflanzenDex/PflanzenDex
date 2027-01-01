// What the reviewer sees before the merge (US-VAR-03): the two entries. A read, so a plain function. It says nothing
// about keepers, not even a number: a count of plants or wishes of one entry can point at one keeper (P-05).
import { appError, failed, ok, shape, type Result } from "../../../kernel";
import type { Species, SpeciesStore } from "../../species";
import type { ReviewStore } from "../../types";
import { pairFields } from "./merge-entries";
import { mergeRefusal } from "./rules";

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
}

export interface MergeStores {
  readonly reviews: ReviewStore;
  readonly species: SpeciesStore;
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
  { reviews, species }: MergeStores,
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
  return ok({ from: toEntry(from), into: toEntry(into) });
}
