import {
  announceWrite,
  isLeftOverToken,
  tabRefusal,
  type ApiError,
  type Response,
} from "../../../shared/data";
import { GENERIC_ERROR_TEXT } from "@/shared/lib/error-text";
import { forgetPhotos } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import requestTable from "@/shared/request/request.de.json";

const requestText = texts(requestTable);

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
 * Sends the raw image file of a private photo (US-WAC-06, US-VAR-07): a write with the caller's repeat-guard `key`
 * (US-QS-03), so the same file sent again after a lost answer is answered with the stored answer, not a second photo. On
 * success the pictures under `target.forget` leave the picture cache at once; the next view asks their new address
 * (NFR-12).
 */
export async function postImage(
  access: UploadAccess,
  target: { path: string; forget: string },
  file: File,
  key: string,
): Promise<Response<unknown>> {
  // A photo is a write too: a tab that loaded another account sends none under that account's token (US-QS-07, P-04).
  const refused = await tabRefusal();
  if (refused) return { ok: false, error: refused };
  try {
    const res = await (access.fetchFn ?? fetch)(`${access.api}${target.path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access.token}`,
        "Content-Type": file.type,
        "Idempotency-Key": key,
      },
      body: file,
    });
    if (!res.ok) return await failure(res, access.token);
    forgetPhotos(access.api, target.forget);
    announceWrite();
    return { ok: true, value: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, error: NETWORK };
  }
}
