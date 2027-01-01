import {
  appError,
  defineOperation,
  failed,
  idField,
  ok,
  shape,
  type ErrorDetail,
} from "../../../kernel";
import { isReviewer } from "../../permissions";
import type { SpeciesStore } from "../../species";
import type { ReviewStore } from "../../types";
import { mergeRefusal } from "./rules";
import type { EntryMergeStore } from "./types";
import { MERGE_WORDING } from "./wording";

export const pairFields = { fromId: idField("fromId"), intoId: idField("intoId") };

const mergeSchema = shape({
  ...pairFields,
  // The reviewer saw both entries and what moves; the merge cannot be undone, so anything but `true` is refused.
  confirm: (value: unknown): true | ErrorDetail =>
    value === true ? true : { field: "confirm", code: "input.invalid" },
});

/**
 * Merges one approved entry of a line into another (US-VAR-03, FR-VAR-01, P-10): the plants, care profiles, wishes and
 * trade names of all keepers point to the remaining entry, the merged name stays findable. Reviewers only, and never
 * released to an AI connection (FR-VAR-04). The answer names the two entries and no account (P-05).
 */
export const catalogMergeEntries = (
  reviews: ReviewStore,
  species: SpeciesStore,
  entries: EntryMergeStore,
) =>
  defineOperation({
    name: "catalog.merge_entries",
    schema: mergeSchema,
    authorized: isReviewer(reviews),
    run: async ({ userId }, { fromId, intoId }) => {
      const from = await species.find(userId, fromId);
      const into = await species.find(userId, intoId);
      const refusal = mergeRefusal(from, into);
      if (refusal) return failed(appError(refusal));
      const outcome = await entries.merge(userId, { fromId, intoId, wording: MERGE_WORDING });
      if (outcome === "refused") return failed(appError("review.entry_not_mergeable"));
      if (outcome === "conflict") return failed(appError("review.entry_merge_conflict"));
      return ok({ fromId, intoId });
    },
  });
