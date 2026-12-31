// Logs a variegation event (US-VAR-07). Writes go through `variegation.record` only (P-03); the photo follows with
// `variegation.photo`.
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
} from "../../../kernel";
import type { SpecimenStore, SpeciesSource } from "../../../collection";
import { datedPlant } from "../../shared/dated-plant";
import { switchedOff } from "../guard";
import type { VariegationStore } from "../types";
import { isVariegated } from "../variegated";
import { futureDate, typeField, withNote } from "./fields";

export interface VariegationRecordDependencies {
  readonly events: Pick<VariegationStore, "create">;
  readonly specimens: Pick<SpecimenStore, "find">;
  readonly species: Pick<SpeciesSource, "find">;
  /** Whether the keeper switched the variegation function off (US-ONB-09). */
  readonly keeperOff: (userId: string) => Promise<boolean>;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

const schema = withNote(
  shape({
    specimenId: idField("specimenId"),
    timeZone: timeZoneField("timeZone"),
    date: orNull(calendarDateField("date")),
    type: typeField,
  }),
);

/**
 * Logs an event of a variegated plant (US-VAR-07). The date defaults to today in the keeper's time zone (NFR-08) and may
 * be an earlier day; a future date is refused (`variegation.date_in_future`). Only a plant of a variegated cultivar takes
 * events (`variegation.not_variegated`). A foreign or unknown plant is `specimen.not_found`, an archived one
 * `specimen.archived`; with the keeper switch off nothing is written (`onboarding.keeper_off`). Nothing is written for a
 * refusal.
 */
export const variegationRecord = (deps: VariegationRecordDependencies) =>
  defineOperation({
    name: "variegation.record",
    schema,
    run: async ({ userId }, input) => {
      if (await deps.keeperOff(userId)) return switchedOff;
      const plant = await datedPlant(deps, userId, input, futureDate);
      if (!plant.ok) return plant;
      const { specimen, date } = plant.value;
      if (!(await isVariegated(deps.species, userId, specimen.speciesId)))
        return failed(appError("variegation.not_variegated"));
      const r = await deps.events.create(userId, {
        specimenId: specimen.id,
        date,
        type: input.type,
        note: input.note,
      });
      return r === "specimen_unknown" ? failed(appError("specimen.not_found")) : ok(r);
    },
  });
