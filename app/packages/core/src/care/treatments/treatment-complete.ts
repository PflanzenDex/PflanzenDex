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
  type Result,
} from "../../kernel";
import type { SpecimenStore } from "../../collection";
import { treatmentOfActivePlant } from "../treatment-data/treatment-of-active-plant";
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

interface CheckDependencies extends Pick<CompleteDependencies, "specimens" | "clock"> {
  readonly treatments: Pick<TreatmentStore, "find">;
}

/** The day the tick-off records, or its refusal: an unknown or foreign treatment, an archived plant, a day out of bounds. */
async function doneDay(
  deps: CheckDependencies,
  userId: string,
  input: { readonly id: string; readonly timeZone: string; readonly date: string | null },
): Promise<Result<string>> {
  const found = await treatmentOfActivePlant(deps, userId, input.id);
  return found.ok ? recentWriteDay(deps.clock(), input) : found;
}

/**
 * What the operation would refuse, without writing: asked before a tick-off of an AI client becomes a draft (US-KI-14).
 */
export const treatmentCompleteCheck =
  (deps: CheckDependencies) =>
  async (userId: string, input: unknown): Promise<Result<unknown>> => {
    const r = schema(input);
    return r.ok ? doneDay(deps, userId, r.value) : r;
  };

/**
 * Ticks a treatment off (US-BEH-03): `done` and the done date, the local calendar date in the user's time zone
 * (NFR-08, FR-BEH-03), or `date`: the day a waiting tick was made (US-QS-30) or the one the keeper names through the AI
 * client (US-KI-14), never after today and at most 90 days back. The treatment is addressed by its ID, never by its position (FR-BEH-02). Idempotent: an already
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
      const day = await doneDay(deps, userId, input);
      if (!day.ok) return day;
      const done = await deps.treatments.complete(userId, input.id, day.value);
      if (done === "unknown") return failed(appError("treatment.not_found"));
      const { changed, ...treatment } = done;
      return ok<CompleteResult>({ treatment, changed });
    },
  });

export { schema as treatmentCompleteSchema };
