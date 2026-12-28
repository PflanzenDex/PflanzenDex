import {
  appError,
  calendarDateField,
  defineOperation,
  failed,
  idField,
  ok,
  orNull,
  shape,
  timeZoneField,
  recentWriteDay,
} from "../../kernel";
import { SPECIMEN_STATUS_ARCHIVED, type SpecimenStore } from "../../collection";
import type { TreatmentRow, TreatmentStore } from "../treatment-data/treatment-types";

export interface CompleteDependencies {
  readonly treatments: Pick<TreatmentStore, "find" | "complete">;
  readonly specimens: Pick<SpecimenStore, "find">;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

export interface CompleteResult {
  readonly treatment: TreatmentRow;
  /** Whether this call set done; a tap on a treatment that was already done (another device) changes nothing (US-QS-32). */
  readonly changed: boolean;
}

// The client sends the time zone (the one of the profile, else the device's, US-ACC-02); it decides which date "today" is.
const schema = shape({
  id: idField("id"),
  timeZone: timeZoneField("timeZone"),
  date: orNull(calendarDateField("date")),
});

/**
 * Ticks a treatment off (US-BEH-03): `done` and the done date, the local calendar date in the user's time zone
 * (NFR-08, FR-BEH-03), or `date`, the day a waiting tick was made, never after today (US-QS-30). The treatment is addressed by its ID, never by its position (FR-BEH-02). Idempotent: an already
 * done treatment answers with its stored row and keeps the first done date, so a second tap or a second device changes
 * nothing. A foreign or unknown ID looks the same, `treatment.not_found` (P-04); a treatment of an archived specimen
 * is refused (`specimen.archived`, P-10). The open list and the cards derive from the store, so the treatment leaves
 * them and the next date moves up without any further write (P-01).
 */
export const treatmentComplete = (deps: CompleteDependencies) =>
  defineOperation({
    name: "treatment.complete",
    schema,
    run: async ({ userId }, input) => {
      const found = await deps.treatments.find(userId, input.id);
      if (!found) return failed(appError("treatment.not_found"));
      const specimen = await deps.specimens.find(userId, found.specimenId);
      if (!specimen) return failed(appError("treatment.not_found"));
      if (specimen.status === SPECIMEN_STATUS_ARCHIVED)
        return failed(appError("specimen.archived", { data: { specimenId: specimen.id } }));
      const day = recentWriteDay(deps.clock(), input);
      if (!day.ok) return day;
      const done = await deps.treatments.complete(userId, input.id, day.value);
      if (done === "unknown") return failed(appError("treatment.not_found"));
      const { changed, ...treatment } = done;
      return ok<CompleteResult>({ treatment, changed });
    },
  });

export { schema as treatmentCompleteSchema };
