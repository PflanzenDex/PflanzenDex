import { MEDIA_LIMITS } from "@pflanzendex/core";
import {
  announceWrite,
  currentTimeZone,
  isLeftOverToken,
  tabRefusal,
  type ApiError,
  type Response,
} from "../../../../shared/data";
import { GENERIC_ERROR_TEXT } from "@/shared/lib/error-text";
import { forgetPhotos } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import requestTable from "@/shared/request/request.de.json";
import table from "./measurement-photo.de.json";

const requestText = texts(requestTable);
const ui = texts(table);

type FetchFn = typeof fetch;
export interface UploadAccess {
  api: string;
  token: string;
  fetchFn?: FetchFn;
}

const NETWORK: ApiError = {
  code: "network.not_reachable",
  text: requestText("unreachable"),
};

// A 401 of the token a renewal left unrenewed is the network, like the photo's lost answer (US-ACC-01, issue 3343).
async function failure(
  res: globalThis.Response,
  token: string,
): Promise<{ ok: false; error: ApiError }> {
  if (res.status === 401)
    return isLeftOverToken(token)
      ? { ok: false, error: NETWORK }
      : { ok: false, error: { code: "access.not_signed_in", text: requestText("signIn") } };
  const body = (await res.json().catch(() => ({}))) as { error?: ApiError };
  return { ok: false, error: body.error ?? { code: "server.error", text: GENERIC_ERROR_TEXT } };
}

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
  const path = `/specimens/${encodeURIComponent(specimenId)}/measurements/photo?${query}`;
  // A photo is a write too: a tab that loaded another account sends none under that account's token (US-QS-07, P-04).
  const refused = await tabRefusal();
  if (refused) return { ok: false, error: refused };
  try {
    const res = await (access.fetchFn ?? fetch)(`${access.api}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access.token}`,
        "Content-Type": photo.file.type,
        "Idempotency-Key": key,
      },
      body: photo.file,
    });
    if (!res.ok) return await failure(res, access.token);
    // The replaced picture leaves the picture cache at once; the next view asks its new address (NFR-12).
    forgetPhotos(access.api, `/specimens/${encodeURIComponent(specimenId)}/`);
    announceWrite();
    return { ok: true, value: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, error: NETWORK };
  }
}

/** Quick check before sending (the server checks again, P-03): type and size. `null` means fine. */
export function photoProblem(file: File): string | null {
  if (!(MEDIA_LIMITS.uploadTypes as readonly string[]).includes(file.type))
    return ui("problem.type");
  if (file.size > MEDIA_LIMITS.uploadMaxBytes)
    return ui("problem.size", { mb: MEDIA_LIMITS.uploadMaxBytes / 1024 / 1024 });
  return null;
}
