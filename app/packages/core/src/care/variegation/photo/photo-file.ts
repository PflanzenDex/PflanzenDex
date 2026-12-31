import { appError, failed, isId, photoSize } from "../../../kernel";
import type { Result } from "../../../kernel";
import type { SpecimenStore } from "../../../collection";
import type { PhotoFileDependencies } from "../../measurements/capture/file";
import type { VariegationStore } from "../types";

export interface VariegationPhotoFileDependencies {
  readonly events: Pick<VariegationStore, "find">;
  readonly specimens: Pick<SpecimenStore, "find">;
  readonly images: PhotoFileDependencies["images"];
}

/**
 * The cleaned photo of an event (US-VAR-07, private P-05): only for the owner of the plant. A foreign plant looks like a
 * missing one (P-04); an event without a photo is `variegation.photo_not_found`. `sizes` picks the thumbnail (NFR-12).
 */
export async function variegationPhotoFile(
  deps: VariegationPhotoFileDependencies,
  userId: string,
  target: {
    readonly specimenId: string;
    readonly eventId: string;
    readonly sizes?: readonly string[];
  },
): Promise<Result<{ readonly bytes: Uint8Array; readonly contentType: string }>> {
  const wanted = photoSize(target.sizes ?? []);
  if (!wanted.ok) return wanted;
  if (!isId(target.specimenId)) return failed(appError("specimen.not_found"));
  const specimen = await deps.specimens.find(userId, target.specimenId.toLowerCase());
  if (!specimen) return failed(appError("specimen.not_found"));
  const event = isId(target.eventId)
    ? await deps.events.find(userId, specimen.id, target.eventId.toLowerCase())
    : null;
  if (!event?.photo) return failed(appError("variegation.photo_not_found"));
  return deps.images.read(userId, event.photo, wanted.value);
}
