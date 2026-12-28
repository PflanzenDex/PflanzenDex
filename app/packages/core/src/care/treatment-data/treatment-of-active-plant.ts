// The treatment a write addresses by its ID (FR-BEH-02), shared by the tick-off and its undo (US-BEH-03, US-QS-32).
import { appError, failed, ok, type Result } from "../../kernel";
import { isActive, type SpecimenStore } from "../../collection";
import type { TreatmentRow, TreatmentStore } from "./treatment-types";

/**
 * The account's own treatment of a not archived plant. A foreign and an unknown ID look the same,
 * `treatment.not_found` (P-04); a treatment of an archived specimen is `specimen.archived` (P-10).
 */
export async function treatmentOfActivePlant(
  deps: {
    readonly treatments: Pick<TreatmentStore, "find">;
    readonly specimens: Pick<SpecimenStore, "find">;
  },
  userId: string,
  treatmentId: string,
): Promise<Result<TreatmentRow>> {
  const found = await deps.treatments.find(userId, treatmentId);
  if (!found) return failed(appError("treatment.not_found"));
  const specimen = await deps.specimens.find(userId, found.specimenId);
  if (!specimen) return failed(appError("treatment.not_found"));
  return isActive(specimen)
    ? ok(found)
    : failed(appError("specimen.archived", { data: { specimenId: specimen.id } }));
}
