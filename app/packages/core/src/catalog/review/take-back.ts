import { defineOperation, appError, failed, ok, idField, shape, type Result } from "../../kernel";
import { isOperator } from "../permissions";
import {
  isApprovedSpecies,
  type ReviewCase,
  type ReviewStore,
  type TakeBackOutcome,
} from "../types";
import { reasonField } from "./review";

const takeBackSchema = shape({
  id: idField("id"),
  reason: reasonField,
});

/**
 * The store's answer: the case back as a proposal, the count of linked cultivar entries or of other keepers'
 * references, no such case, or a host whose database cannot count the references (fail closed, nothing changed).
 */
function settle(outcome: TakeBackOutcome): Result<ReviewCase> {
  if (outcome === null) return failed(appError("review.not_found"));
  if (outcome === "unavailable") return failed(appError("review.take_back_unavailable"));
  if (outcome === "creator_missing") return failed(appError("review.creator_missing"));
  if ("linkedCultivars" in outcome) {
    const data = { cultivars: outcome.linkedCultivars };
    return failed(appError("review.approval_linked", { data }));
  }
  if ("inUse" in outcome) {
    return failed(appError("review.approval_in_use", { data: { ...outcome.inUse } }));
  }
  return ok(outcome);
}

/**
 * Takes an approval back (US-BES-10, Q-165): an approved species (`curated` or `reviewed`) returns to `proposal`, is
 * visible to its creator only and is back in the review list. The reason is required and the decision is logged.
 * Operators only; the database checks the role again. A species that other keepers use is refused with
 * `review.approval_in_use` and its count, a species that approved cultivar entries link to with
 * `review.approval_linked` and their number (US-VAR-03); nothing changes then.
 */
export const catalogTakeBack = (store: ReviewStore) =>
  defineOperation({
    name: "catalog.take_back",
    schema: takeBackSchema,
    authorized: isOperator(store),
    run: async (context, input) => {
      if (input.reason === null) return failed(appError("review.reason_missing"));
      const reviewCase = await store.find(context.userId, input.id);
      if (!reviewCase) return failed(appError("review.not_found"));
      if (!isApprovedSpecies({ reviewStatus: reviewCase.status })) {
        return failed(appError("review.status_invalid"));
      }
      return settle(await store.takeBack(context.userId, input.id, input.reason));
    },
  });
