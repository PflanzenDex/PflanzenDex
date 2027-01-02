import { MEDIA_LIMITS } from "@pflanzendex/core";
import { currentTimeZone, type Response } from "../../../../shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { postImage, type UploadAccess } from "../../../shared/api/photo-upload";
import table from "./measurement-photo.de.json";

const ui = texts(table);

/**
 * Sends the raw image file for the measurement of `date` (US-WAC-06). The repeat-guard key is the caller's (`key`, the key of
 * the action, US-QS-03): the action names the photo's identity (its file name, size and date modified), so the same file sent
 * again after a lost answer carries the same key and the server answers it with the stored answer, not a second photo; another
 * photo gets its own key. A deliberate replace is another path (`replace=true`), so it is another write.
 */
export async function uploadPhoto(
  access: UploadAccess,
  specimenId: string,
  photo: { file: File; date?: string; replace?: boolean },
  key: string,
): Promise<Response<unknown>> {
  const query = new URLSearchParams({ timeZone: currentTimeZone() });
  if (photo.date) query.set("date", photo.date);
  if (photo.replace) query.set("replace", "true");
  const specimen = `/specimens/${encodeURIComponent(specimenId)}`;
  const path = `${specimen}/measurements/photo?${query}`;
  return postImage(access, { path, forget: `${specimen}/` }, photo.file, key);
}

/** Quick check before sending (the server checks again, P-03): type and size. `null` means fine. */
export function photoProblem(file: File): string | null {
  if (!(MEDIA_LIMITS.uploadTypes as readonly string[]).includes(file.type))
    return ui("problem.type");
  if (file.size > MEDIA_LIMITS.uploadMaxBytes)
    return ui("problem.size", { mb: MEDIA_LIMITS.uploadMaxBytes / 1024 / 1024 });
  return null;
}
