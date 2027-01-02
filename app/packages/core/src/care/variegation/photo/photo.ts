// The photo of a variegation event (US-VAR-07): stored through the same pipeline as a measurement photo (US-WAC-06),
// so only the processed image exists, without EXIF or GPS data (R-05).
import {
  appError,
  booleanField,
  defineOperation,
  failed,
  idField,
  ok,
  orNull,
  shape,
} from "../../../kernel";
import type { SpecimenStore } from "../../../collection";
import type { JobQueue } from "../../../jobs";
import { digestField, type PhotoStorage } from "../../measurements/capture/photo";
import { editableEvent, switchedOff } from "../guard";
import type { VariegationStore } from "../types";
import { orderVariegationPhotoPurge } from "./purge";

export interface VariegationPhotoDependencies {
  readonly events: Pick<VariegationStore, "find" | "setPhoto">;
  readonly specimens: Pick<SpecimenStore, "find">;
  readonly storage: PhotoStorage;
  readonly queue: JobQueue;
  /** Whether the keeper switched the variegation function off (US-ONB-09). */
  readonly keeperOff: (userId: string) => Promise<boolean>;
  /** A new, unique object name without extension; randomness comes from outside. */
  readonly newName: () => string;
  /** The uploaded file. It is not part of the input: the repeat guard compares `digest` instead. */
  readonly upload: { readonly bytes: Uint8Array; readonly contentType: string };
  readonly clock: () => Date;
}

export interface VariegationPhotoResult {
  readonly eventId: string;
  readonly photo: string;
  readonly width: number;
  readonly height: number;
  readonly replaced: boolean;
}

const schema = shape({
  specimenId: idField("specimenId"),
  eventId: idField("eventId"),
  /** The keeper confirmed that the existing photo of the event is replaced. */
  replace: orNull(booleanField("replace")),
  digest: digestField("digest"),
});

/**
 * Stores the photo of an event (US-VAR-07). A second photo replaces the first only with `replace`, otherwise
 * `variegation.photo_exists`. Invalid or too large files are refused by the media pipeline. The new object is written
 * first and the old one removed after the event points to the new one, so a failure never leaves it without its photo.
 */
export const variegationPhoto = (deps: VariegationPhotoDependencies) =>
  defineOperation({
    name: "variegation.photo",
    schema,
    run: async ({ userId }, input) => {
      if (await deps.keeperOff(userId)) return switchedOff;
      const target = await editableEvent(deps, userId, input);
      if (!target.ok) return target;
      const replace = input.replace ?? false;
      if (target.value.photo && !replace) return failed(appError("variegation.photo_exists"));
      const name = `${deps.newName()}.webp`;
      const stored = await deps.storage.put(userId, name, deps.upload);
      if (!stored.ok) return stored;
      const set = await deps.events.setPhoto(userId, input, name, { replace });
      if (!set) {
        await deps.storage.remove(userId, name);
        // Another photo arrived while this one was stored, or the event is gone.
        const now = await editableEvent(deps, userId, input);
        return now.ok ? failed(appError("variegation.photo_exists")) : now;
      }
      const ordered = await orderVariegationPhotoPurge(deps, userId, set.previous);
      if (!ordered.ok) return ordered;
      return ok<VariegationPhotoResult>({
        eventId: input.eventId,
        photo: name,
        width: stored.value.width,
        height: stored.value.height,
        replaced: set.previous !== null,
      });
    },
  });
