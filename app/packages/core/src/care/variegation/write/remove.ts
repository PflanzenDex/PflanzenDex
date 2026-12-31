// Removes an event logged by mistake (US-VAR-07), with the keeper's explicit confirmation; its photo object follows in
// the background (P-10: a failed removal retries).
import {
  appError,
  defineOperation,
  failed,
  idField,
  ok,
  shape,
  type Result,
} from "../../../kernel";
import type { SpecimenStore } from "../../../collection";
import type { JobQueue } from "../../../jobs";
import { editableEvent, switchedOff } from "../guard";
import { orderVariegationPhotoPurge } from "../photo/purge";
import type { VariegationStore } from "../types";
import { confirmedField } from "./fields";

export interface VariegationRemoveDependencies {
  readonly events: Pick<VariegationStore, "find" | "remove">;
  readonly specimens: Pick<SpecimenStore, "find">;
  readonly queue: JobQueue;
  /** Whether the keeper switched the variegation function off (US-ONB-09). */
  readonly keeperOff: (userId: string) => Promise<boolean>;
  readonly clock: () => Date;
}

const schema = shape({
  specimenId: idField("specimenId"),
  eventId: idField("eventId"),
  confirmed: confirmedField,
});

/**
 * Removes one event of one plant of the keeper for good (US-VAR-07). A foreign, unknown or other-plant event is
 * `variegation.not_found` (P-04), an archived plant `specimen.archived`; with the keeper switch off nothing is removed.
 */
export const variegationRemove = (deps: VariegationRemoveDependencies) =>
  defineOperation({
    name: "variegation.remove",
    schema,
    run: async ({ userId }, { specimenId, eventId }): Promise<Result<{ id: string }>> => {
      if (await deps.keeperOff(userId)) return switchedOff;
      const event = await editableEvent(deps, userId, { specimenId, eventId });
      if (!event.ok) return event;
      const removed = await deps.events.remove(userId, specimenId, eventId);
      if (!removed) return failed(appError("variegation.not_found"));
      const ordered = await orderVariegationPhotoPurge(deps, userId, removed.photo);
      if (!ordered.ok) return ordered;
      return ok({ id: eventId });
    },
  });
