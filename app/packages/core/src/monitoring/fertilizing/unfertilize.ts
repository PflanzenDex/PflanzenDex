// The undo of "Gedüngt" (US-BES-20): removes that day's fertilizing entries again. It mirrors the undo of "Gegossen"
// (`monitoring.unwater`) and is a validating operation like the write it reverts (P-03).
import { activeSpecimenIds, type SpecimenStore } from "../../collection";
import {
  calendarDateField,
  daysBetween,
  defineOperation,
  idListField,
  localToday,
  ok,
  orNull,
  shape,
  timeZoneField,
  refusedDate,
} from "../../kernel";
import type { FertilizingStore } from "./types";
import { MAX_WATERED } from "../watering/watering";

export interface UnfertilizedDependencies {
  readonly specimens: Pick<SpecimenStore, "list">;
  readonly fertilizing: Pick<FertilizingStore, "unrecord">;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

export interface UnfertilizeResult {
  /** The local calendar date whose entries were looked at (NFR-08). */
  readonly date: string;
  readonly specimens: readonly string[];
  /** How many entries were removed; 0 when there was nothing to remove. */
  readonly removed: number;
}

const schema = shape({
  specimenIds: idListField("specimenIds", MAX_WATERED),
  timeZone: timeZoneField("timeZone"),
  // The date of the write the undo takes back; without it today.
  date: orNull(calendarDateField("date")),
});

/**
 * Undo of "Gedüngt": removes the entries of the given plants for today's local date in `timeZone` (NFR-08), or for
 * yesterday when the write came before midnight; any other date is invalid input. Entries of other days stay. A foreign
 * or unknown plant is `specimen.not_found` and an archived one `specimen.archived`; all or nothing. Idempotent: a repeat,
 * or a plant without an entry for that day, removes nothing and is not an error.
 */
export const monitoringUnfertilize = (deps: UnfertilizedDependencies) =>
  defineOperation({
    name: "monitoring.unfertilize",
    schema,
    run: async ({ userId }, input) => {
      const plants = await activeSpecimenIds(deps.specimens, userId, input.specimenIds);
      if (!plants.ok) return plants;
      const today = localToday(deps.clock(), input.timeZone);
      if (input.date !== null && ![0, 1].includes(daysBetween(input.date, today)))
        return refusedDate();
      const date = input.date ?? today;
      const ids = plants.value;
      const { removed } = await deps.fertilizing.unrecord(
        userId,
        ids.map((specimenId) => ({ specimenId, date })),
      );
      return ok<UnfertilizeResult>({ date, specimens: ids, removed });
    },
  });
