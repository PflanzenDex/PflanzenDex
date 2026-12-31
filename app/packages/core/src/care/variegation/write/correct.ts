// Corrects a logged variegation event (US-VAR-07): date, type and note, and it can take the photo off. It needs the
// keeper's explicit confirmation (`confirmed`); nothing changes without it.
import {
  appError,
  booleanField,
  calendarDateField,
  defineOperation,
  failed,
  idField,
  localToday,
  ok,
  orNull,
  shape,
  timeZoneField,
} from "../../../kernel";
import type { SpecimenStore } from "../../../collection";
import type { JobQueue } from "../../../jobs";
import { editableEvent, switchedOff } from "../guard";
import { orderVariegationPhotoPurge } from "../photo/purge";
import type { VariegationStore } from "../types";
import { confirmedField, futureDate, typeField, withNote } from "./fields";

export interface VariegationCorrectDependencies {
  readonly events: Pick<VariegationStore, "find" | "update">;
  readonly specimens: Pick<SpecimenStore, "find">;
  /** Removes the object of a photo that was taken off, in the background. */
  readonly queue: JobQueue;
  /** Whether the keeper switched the variegation function off (US-ONB-09). */
  readonly keeperOff: (userId: string) => Promise<boolean>;
  readonly clock: () => Date;
}

const schema = withNote(
  shape({
    specimenId: idField("specimenId"),
    eventId: idField("eventId"),
    timeZone: timeZoneField("timeZone"),
    date: calendarDateField("date"),
    type: typeField,
    removePhoto: orNull(booleanField("removePhoto")),
    confirmed: confirmedField,
  }),
);

/**
 * Sets date, type and note of one event of one plant (US-VAR-07). A foreign, unknown or other-plant event is
 * `variegation.not_found`, an archived plant `specimen.archived`, a future date `variegation.date_in_future`; with the
 * keeper switch off nothing changes. The photo stays unless `removePhoto` is set.
 */
export const variegationCorrect = (deps: VariegationCorrectDependencies) =>
  defineOperation({
    name: "variegation.correct",
    schema,
    run: async ({ userId }, input) => {
      if (await deps.keeperOff(userId)) return switchedOff;
      const event = await editableEvent(deps, userId, input);
      if (!event.ok) return event;
      if (input.date > localToday(deps.clock(), input.timeZone)) return futureDate;
      const changed = await deps.events.update(userId, input.specimenId, input.eventId, {
        date: input.date,
        type: input.type,
        note: input.note,
        removePhoto: input.removePhoto ?? false,
      });
      if (!changed) return failed(appError("variegation.not_found"));
      const ordered = await orderVariegationPhotoPurge(deps, userId, changed.removedPhoto);
      if (!ordered.ok) return ordered;
      return ok(changed.row);
    },
  });
