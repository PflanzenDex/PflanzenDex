import { isId } from "../../../kernel";
import type { Result } from "../../../kernel";
import { plantPhotoFile, type PlantPhotoDependencies } from "../../shared/plant-photo";
import type { VariegationStore } from "../types";

export interface VariegationPhotoFileDependencies extends PlantPhotoDependencies {
  readonly events: Pick<VariegationStore, "find">;
}

/**
 * The cleaned photo of an event (US-VAR-07, private P-05): only for the owner of the plant. A foreign plant looks like a
 * missing one (P-04); an event without a photo is `variegation.photo_not_found`. `sizes` picks the thumbnail (NFR-12).
 */
export function variegationPhotoFile(
  deps: VariegationPhotoFileDependencies,
  userId: string,
  target: {
    readonly specimenId: string;
    readonly eventId: string;
    readonly sizes?: readonly string[];
  },
): Promise<Result<{ readonly bytes: Uint8Array; readonly contentType: string }>> {
  return plantPhotoFile(deps, userId, target, {
    missing: "variegation.photo_not_found",
    nameOf: async (specimenId) =>
      isId(target.eventId)
        ? (await deps.events.find(userId, specimenId, target.eventId.toLowerCase()))?.photo
        : null,
  });
}
