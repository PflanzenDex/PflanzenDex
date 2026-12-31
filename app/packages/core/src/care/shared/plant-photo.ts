// The photo of a log entry of an own plant (US-WAC-05, US-VAR-07, private by default P-05).
import { appError, failed, isId, photoSize } from "../../kernel";
import type { ErrorCode, PhotoSize, Result } from "../../kernel";
import type { SpecimenStore } from "../../collection";

type StoredImage = { readonly bytes: Uint8Array; readonly contentType: string };

export interface PlantPhotoDependencies {
  readonly specimens: Pick<SpecimenStore, "find">;
  /** Reads a stored image in a size; structurally the `ImageReader` of `media` (ADR 0003: no edge to `media`). */
  readonly images: {
    read(accountId: string, name: string, size: PhotoSize): Promise<Result<StoredImage>>;
  };
}

/** The entry asked for: the name of its photo, if it has one, and the code that says it has none. */
export interface PhotoEntry {
  readonly nameOf: (specimenId: string) => Promise<string | null | undefined>;
  readonly missing: ErrorCode;
}

/**
 * The cleaned photo of an entry, only for the owner of the plant: a foreign plant looks like a missing one (P-04). `sizes`
 * picks the thumbnail for tiles and cards (NFR-12); without it the stored copy is answered.
 */
export async function plantPhotoFile(
  deps: PlantPhotoDependencies,
  userId: string,
  target: { readonly specimenId: string; readonly sizes?: readonly string[] },
  entry: PhotoEntry,
): Promise<Result<StoredImage>> {
  const wanted = photoSize(target.sizes ?? []);
  if (!wanted.ok) return wanted;
  if (!isId(target.specimenId)) return failed(appError("specimen.not_found"));
  const specimen = await deps.specimens.find(userId, target.specimenId.toLowerCase());
  if (!specimen) return failed(appError("specimen.not_found"));
  const name = await entry.nameOf(specimen.id);
  if (!name) return failed(appError(entry.missing));
  return deps.images.read(userId, name, wanted.value);
}
