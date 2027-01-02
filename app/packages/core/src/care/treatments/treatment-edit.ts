// Changing a planned treatment (US-BEH-01): move its date or delete it. Each date of a course is an individual
// treatment, so both change this one date only. Both are validating operations (P-03), like the tick-off.
import { appError, defineOperation, failed, idField, ok, shape, type Result } from "../../kernel";
import type { SpecimenStore } from "../../collection";
import { dateField } from "../shared/fields";
import { treatmentOfActivePlant } from "../treatment-data/treatment-of-active-plant";
import type { TreatmentRow, TreatmentStore } from "../treatment-data/treatment-types";

export interface TreatmentEditDependencies {
  readonly treatments: Pick<TreatmentStore, "find" | "reschedule" | "remove">;
  readonly specimens: Pick<SpecimenStore, "find">;
}

export interface RescheduledTreatment {
  readonly treatment: TreatmentRow;
}

export interface DeletedTreatment {
  readonly treatmentId: string;
}

const rescheduleSchema = shape({ id: idField("id"), date: dateField("date") });
const deleteSchema = shape({ id: idField("id") });

const alreadyDone = (treatmentId: string) =>
  failed(appError("treatment.already_done", { data: { treatmentId } }));

/**
 * The account's own open treatment of a not archived plant: a foreign and an unknown ID are `treatment.not_found`
 * (P-04), an archived plant is `specimen.archived`, a ticked-off one stays as it is, `treatment.already_done` (P-10).
 */
async function openTreatment(
  deps: TreatmentEditDependencies,
  userId: string,
  id: string,
): Promise<Result<TreatmentRow>> {
  const found = await treatmentOfActivePlant(deps, userId, id);
  if (!found.ok) return found;
  return found.value.done ? alreadyDone(id) : found;
}

/** Moves the date of one planned treatment; a past day is allowed, as when planning (US-BEH-01). */
export const treatmentReschedule = (deps: TreatmentEditDependencies) =>
  defineOperation({
    name: "treatment.reschedule",
    schema: rescheduleSchema,
    run: async ({ userId }, input) => {
      const found = await openTreatment(deps, userId, input.id);
      if (!found.ok) return found;
      // The store moves the row only while it is open, so a tick-off in between is not changed.
      const moved = await deps.treatments.reschedule(userId, input.id, input.date);
      if (moved === "unknown") return failed(appError("treatment.not_found"));
      if (moved === "done") return alreadyDone(input.id);
      return ok<RescheduledTreatment>({ treatment: moved });
    },
  });

/** Deletes one planned treatment; there is no restore, the web holds the request back for its undo (US-QS-32). */
export const treatmentDelete = (deps: TreatmentEditDependencies) =>
  defineOperation({
    name: "treatment.delete",
    schema: deleteSchema,
    run: async ({ userId }, input) => {
      const found = await openTreatment(deps, userId, input.id);
      if (!found.ok) return found;
      const removed = await deps.treatments.remove(userId, input.id);
      if (removed === "unknown") return failed(appError("treatment.not_found"));
      if (removed === "done") return alreadyDone(input.id);
      return ok<DeletedTreatment>({ treatmentId: input.id });
    },
  });
