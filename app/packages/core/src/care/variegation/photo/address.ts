// The private address of an event photo (US-VAR-07, NFR-12). Pure, like the address of a measurement photo: the server
// and the web build it through this helper, so the version is never left out.
import { photoVersion } from "../../measurements/capture/file";

/**
 * The private address of the photo of a variegation event:
 * `/specimens/:id/variegation-events/:eventId/photo?v=<version>`. A replaced photo has a new address, so neither the
 * browser's HTTP cache nor the picture cache of the web answers the old picture (NFR-12). The read route answers the
 * current photo and ignores `v`.
 */
export function variegationPhotoPath(target: {
  readonly specimenId: string;
  readonly eventId: string;
  readonly photo: string;
}): string {
  const specimen = encodeURIComponent(target.specimenId);
  const event = encodeURIComponent(target.eventId);
  const version = encodeURIComponent(photoVersion(target.photo));
  return `/specimens/${specimen}/variegation-events/${event}/photo?v=${version}`;
}
