// The undo of "Gedüngt" (US-BES-20): removes that day's fertilizing entries again. It follows the rules of the undo of
// "Gegossen" (`takeBackDay`) and is a validating operation like the write it reverts (P-03).
import type { SpecimenStore } from "../../collection";
import { defineOperation } from "../../kernel";
import { batchSwitchedOff, type BatchSwitchDependencies } from "../watering/batch-switch";
import { takeBackDay, takeBackSchema, type TakenBack } from "../watering/take-back-day";
import type { FertilizingStore } from "./types";

export interface UnfertilizedDependencies extends BatchSwitchDependencies {
  readonly specimens: Pick<SpecimenStore, "list">;
  readonly fertilizing: Pick<FertilizingStore, "unrecord">;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

export type UnfertilizeResult = TakenBack;

/**
 * Undo of "Gedüngt" (US-BES-20): removes the entries of the given plants for one day (`takeBackDay`). With the keeper
 * switch off nothing is removed (`onboarding.keeper_off`).
 */
export const monitoringUnfertilize = (deps: UnfertilizedDependencies) =>
  defineOperation({
    name: "monitoring.unfertilize",
    schema: takeBackSchema,
    run: async ({ userId }, input) =>
      (await deps.keeperOff(userId))
        ? batchSwitchedOff()
        : takeBackDay(deps, deps.fertilizing, userId, input),
  });
