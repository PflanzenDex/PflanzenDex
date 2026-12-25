import { tabRefusal, type ApiError } from "../../data/api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./browser.de.json";
import type { PhotoCopies } from "./use-stored-photo.copies";

const FAILED: ApiError = {
  code: "network.not_reachable",
  text: texts(table)("storedPhoto.unreachable"),
};

/** What a download came to: the picture (a `standIn` when the device's thumb shows for a full picture) or the error. */
export type Download = { ok: true; blob: Blob; standIn: boolean } | { ok: false; error: ApiError };

/** One picture to fetch: its address, its API path, whether it is the thumb, and the token that signs the request. */
export interface PictureRequest {
  readonly url: string;
  readonly path: string;
  readonly thumb: boolean;
  readonly token: () => Promise<string | undefined>;
}

/** The device's copy of the path, when the server cannot be reached (US-QS-30). */
async function fromCopy(req: PictureRequest, copies: PhotoCopies | undefined): Promise<Download> {
  const blob = await copies?.read(req.path);
  return blob ? { ok: true, blob, standIn: !req.thumb } : { ok: false, error: FAILED };
}

/** The server answered: a thumb is kept; a picture gone on the server loses its copy too (US-QS-30). */
async function arrived(
  res: Response,
  req: PictureRequest,
  copies: PhotoCopies | undefined,
): Promise<Download> {
  if (!res.ok) {
    if (res.status === 404) void copies?.forget(req.path);
    const body = (await res.json()) as { error?: ApiError };
    return { ok: false, error: body.error ?? FAILED };
  }
  const blob = await res.blob();
  // A picture that arrives after the account changed or was signed out is neither kept nor shown (US-QS-30).
  const late = await tabRefusal();
  if (late || copies?.holds() === false) return { ok: false, error: late ?? FAILED };
  if (req.thumb) void copies?.keep(req.path, blob);
  return { ok: true, blob, standIn: false };
}

/**
 * Asks the server for the picture and keeps a thumb on the device (US-QS-30). When the server cannot be reached, the device's
 * copy of the path shows instead; a thumb standing in for a full picture is a stand-in and is not kept under the full address.
 * `readers` gives the copies of the reader that asks, once the lazy stored code has loaded (US-QS-30).
 */
export async function download(
  req: PictureRequest,
  readers: () => Promise<PhotoCopies | undefined>,
): Promise<Download> {
  try {
    const copies = await readers();
    const t = await req.token();
    // A tab that loaded another account than the one signed in on the device fetches no photo with that account's token
    // (US-QS-07, P-04, P-05). The check follows the token, as for a read of `useRequest`, and comes right before the fetch.
    const refused = await tabRefusal();
    if (refused) return { ok: false, error: refused };
    const res = await fetch(req.url, { headers: { Authorization: `Bearer ${t}` } }).catch(
      () => undefined,
    );
    return res ? await arrived(res, req, copies) : await fromCopy(req, copies);
  } catch {
    return { ok: false, error: FAILED };
  }
}
