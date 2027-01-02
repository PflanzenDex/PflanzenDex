// The undo of "Gegossen" (US-QS-32): removes today's manual watering entries again. It is a validating operation like the
// write it reverts (P-03); the rules of the write (own specimens, not archived, local date, limit) apply to it too.
import { defineOperation } from "../../kernel";
import type { SpecimenStore } from "../../collection";
import type { WateringStore } from "../types";
import { takeBackDay, takeBackSchema, type TakenBack } from "./take-back-day";

export interface UnwateredDependencies {
  readonly specimens: Pick<SpecimenStore, "list">;
  readonly watering: Pick<WateringStore, "unrecord">;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

export type UnwaterResult = TakenBack;

/** Undo of "Gegossen" (US-QS-32): removes the manual entries of the given specimens for one day (`takeBackDay`). */
export const monitoringUnwater = (deps: UnwateredDependencies) =>
  defineOperation({
    name: "monitoring.unwater",
    schema: takeBackSchema,
    run: ({ userId }, input) => takeBackDay(deps, deps.watering, userId, input),
  });
