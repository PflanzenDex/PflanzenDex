// What every write of a variegation event checks first (US-VAR-07): the keeper switch and the event of an open plant.
import { appError, failed, ok, type Result } from "../../kernel";
import type { SpecimenStore } from "../../collection";
import { openSpecimen } from "../measurements/edit/guard";
import {
  VARIEGATION_KEEPER_SWITCH,
  type VariegationEventRow,
  type VariegationStore,
} from "./types";

/** With the keeper switch off nothing is written (US-ONB-09, P-12). */
export const switchedOff = failed(
  appError("onboarding.keeper_off", { data: { id: VARIEGATION_KEEPER_SWITCH } }),
);

export interface EditableEventDependencies {
  readonly events: Pick<VariegationStore, "find">;
  readonly specimens: Pick<SpecimenStore, "find">;
}

/**
 * The event to change: it must be the account's and belong to the named plant; a foreign, unknown or other-plant event
 * gives the same `variegation.not_found` (P-04). The plant must not be archived.
 */
export async function editableEvent(
  deps: EditableEventDependencies,
  userId: string,
  target: { readonly specimenId: string; readonly eventId: string },
): Promise<Result<VariegationEventRow>> {
  const event = await deps.events.find(userId, target.specimenId, target.eventId);
  if (!event) return failed(appError("variegation.not_found"));
  const plant = await openSpecimen(deps.specimens, userId, target.specimenId);
  return plant.ok ? ok(event) : plant;
}
