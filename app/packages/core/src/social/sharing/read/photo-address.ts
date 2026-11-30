// The private addresses of a shared photo (US-SOZ-04, US-WAC-05, NFR-12). Pure, like `measurementPhotoPath`: the web builds
// the address from the `photo` version of the projection, so the version is never left out of it.
import { photoVersion } from "../../../care";

/**
 * The address of the photo a friend shares: `/friends/:friendshipId/shared/:specimenId/photo?v=<version>`. A replaced photo
 * has a new version and so a new address, so neither the browser's cache nor the picture cache of the web answers the old
 * picture (NFR-12). The route reads the current photo and ignores `v`; the friendship id is the one of `GET /friends`.
 */
export function friendPhotoPath(target: {
  readonly friendshipId: string;
  readonly specimenId: string;
  readonly photo: string;
}): string {
  const friend = encodeURIComponent(target.friendshipId);
  const specimen = encodeURIComponent(target.specimenId);
  return `/friends/${friend}/shared/${specimen}/photo?v=${encodeURIComponent(photoVersion(target.photo))}`;
}

/**
 * The address of the same photo in the keeper's own preview: `/sharing/preview/:specimenId/photo?v=<version>` (no friendship,
 * the account of the caller only).
 */
export function previewPhotoPath(target: {
  readonly specimenId: string;
  readonly photo: string;
}): string {
  const specimen = encodeURIComponent(target.specimenId);
  return `/sharing/preview/${specimen}/photo?v=${encodeURIComponent(photoVersion(target.photo))}`;
}
