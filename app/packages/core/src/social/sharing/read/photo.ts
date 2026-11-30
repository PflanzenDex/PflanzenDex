import { appError, failed, photoSize } from "../../../kernel";
import type { PhotoSize, Result } from "../../../kernel";
import type { SharedPhotos, SharingRow } from "../types";
import { sharingList } from "./list";
import { visibleShares, type FriendViewDependencies } from "./view";

/** A photo as the route sends it: the bytes and their type. */
export interface SharedPhotoFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

export interface SharedPhotoDependencies extends FriendViewDependencies {
  readonly photos: SharedPhotos;
  /** Reads a stored image of an account in a size; structurally the `ImageReader` of `media` (ADR 0003: no edge to `media`). */
  readonly images: {
    read(accountId: string, name: string, size: PhotoSize): Promise<Result<SharedPhotoFile>>;
  };
}

/** The photo asked for: one specimen of the owner, in the sizes asked (none means the stored copy, NFR-12). */
export interface SharedPhotoTarget {
  readonly specimenId: string;
  readonly sizes?: readonly string[];
}

/** Every refusal of a shared photo is this one answer, so a caller learns nothing about what exists (P-05). */
const notShared = () => failed(appError("sharing.photo_not_found"));

/** What `readSharedPhoto` needs besides the ports: the owner, the rows the reader may see, and the photo asked for. */
interface Ask {
  readonly ownerId: string;
  readonly rows: readonly SharingRow[];
  readonly specimenId: string;
  readonly size: PhotoSize;
}

/**
 * The photo of one row the keeper shares, read from the OWNER's prefix (P-04). The object is derived here from the
 * specimen id the route got, never from a name or a measurement id of the client (P-05). A row without `Share_Photos`, a
 * specimen without facts (archived, deleted) and one without a photo are refused alike, as is a missing stored image.
 */
async function readSharedPhoto(
  deps: SharedPhotoDependencies,
  ask: Ask,
): Promise<Result<SharedPhotoFile>> {
  const { ownerId } = ask;
  const row = ask.rows.find((r) => r.specimenId === ask.specimenId.toLowerCase());
  if (!row?.photos) return notShared();
  const facts = await deps.facts.describe(ownerId, [row.specimenId]);
  if (facts.length === 0) return notShared();
  const name = (await deps.photos.of(ownerId, [row.specimenId])).get(row.specimenId);
  if (name === undefined) return notShared();
  const read = await deps.images.read(ownerId, name, ask.size);
  return !read.ok && read.error.code === "media.not_found" ? notShared() : read;
}

/**
 * The photo of a specimen a friend shares with the viewer (US-SOZ-04, US-WAC-05, P-05): it follows the rules of
 * `friendView` (`visibleShares`: a confirmed friendship the database proves, nothing while "Everything private" is on) and
 * needs `Share_Photos` on the row. `sizes` picks the thumbnail (NFR-12); a size other than `thumb` is `input.invalid`
 * before anything is read. Every other refusal is `sharing.photo_not_found`.
 */
export async function friendPhotoFile(
  deps: SharedPhotoDependencies,
  viewerId: string,
  ownerId: string,
  target: SharedPhotoTarget,
): Promise<Result<SharedPhotoFile>> {
  const size = photoSize(target.sizes ?? []);
  if (!size.ok) return size;
  const rows = await visibleShares(deps, viewerId, ownerId);
  return readSharedPhoto(deps, { ownerId, rows, specimenId: target.specimenId, size: size.value });
}

/**
 * The same photo for the keeper's own preview "So sehen Freunde dich" (US-SOZ-04 PV-1): the rules of `sharingPreview`, so
 * the preview shows exactly the photos a friend gets. It reads the account of `ownerId` only and asks for no friendship.
 */
export async function previewPhotoFile(
  deps: SharedPhotoDependencies,
  ownerId: string,
  target: SharedPhotoTarget,
): Promise<Result<SharedPhotoFile>> {
  const size = photoSize(target.sizes ?? []);
  if (!size.ok) return size;
  if (await deps.privacy.everythingPrivate(ownerId)) return notShared();
  const { shared } = await sharingList(deps, ownerId);
  return readSharedPhoto(deps, {
    ownerId,
    rows: shared,
    specimenId: target.specimenId,
    size: size.value,
  });
}
