import {
  defineOperation,
  appError,
  failed,
  idField,
  ok,
  shape,
  type Result,
} from "../../../kernel";
import { speciesSchema, type SpeciesInput } from "./fields";
import { namesFrom, valueFrom } from "./propose";
import type { SpeciesStore } from "../types";
import { DECISION_STATUS_REJECTED } from "../../types";

const idOnly = shape({ id: idField("id") });

/** The values of `speciesSchema` plus the id of the rejected proposal they replace (US-BES-10, Q-166). */
export function reproposeSchema(input: unknown): Result<SpeciesInput & { id: string }> {
  const id = idOnly(input);
  if (!id.ok) return id;
  const values = speciesSchema(input);
  if (!values.ok) return values;
  return ok({ ...values.value, id: id.value.id });
}

/** The refusal of the store, as the error code of the operation; nothing was written. */
function refused(reason: "not_found" | "not_rejected" | "not_yours") {
  if (reason === "not_found") return appError("species.not_found");
  if (reason === "not_rejected") return appError("review.not_rejected");
  return appError("review.not_yours");
}

/**
 * Puts a rejected proposal of the caller back into the review queue, in place (US-BES-10, Q-166): the species keeps its
 * id and every reference, the rejected values and the reason stay as history, and the new values are checked like a new
 * proposal (FR-BES-03: a duplicate is refused with the existing species). Only the creator, only a rejected species.
 */
export const speciesRepropose = (store: SpeciesStore) =>
  defineOperation({
    name: "catalog.repropose",
    schema: reproposeSchema,
    run: async (context, input) => {
      const current = await store.find(context.userId, input.id);
      if (!current) return failed(appError("species.not_found"));
      if (!current.own) return failed(appError("review.not_yours"));
      if (current.reviewStatus !== DECISION_STATUS_REJECTED) {
        return failed(appError("review.not_rejected"));
      }
      const { id, ...fields } = input;
      const values = valueFrom(fields);
      const r = await store.repropose(context.userId, id, values, namesFrom(values));
      if (typeof r === "string") return failed(refused(r));
      return r.kind === "fresh"
        ? ok(r.value)
        : failed(appError("species.duplicate", { data: { existing: r.value } }));
    },
  });
