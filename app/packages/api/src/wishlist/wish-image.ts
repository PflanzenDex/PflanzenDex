import { MEDIA_LIMITS, appError, failed, ok, type ImageDownload } from "@pflanzendex/core";

/** Only Wikimedia's own upload host is ever contacted for an image (US-WUN-04): no foreign host, no SSRF. */
const ORIGINAL = /^https:\/\/upload\.wikimedia\.org\/[^\s@]*$/;
const TIMEOUT_MS = 20_000;

/**
 * Downloads the original of a Commons image (US-WUN-04). The address was derived from the Commons API answer, but
 * is checked again here: https, host `upload.wikimedia.org`, no credentials, no redirect, a time limit and the upload
 * size limit (announced and real). A missing file is `wish.image_not_found`, any other failure `source.unavailable`.
 * The body is read as a stream and cut at the limit, so a body without or with a lying length cannot fill memory (NFR-12, issue 3437).
 */
export function createWikimediaDownload(deps: {
  fetch: typeof fetch;
  userAgent: string;
}): ImageDownload {
  return {
    async get(url) {
      if (!ORIGINAL.test(url)) return failed(appError("wish.image_source_unsupported"));
      try {
        const res = await deps.fetch(url, {
          redirect: "error",
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { "User-Agent": deps.userAgent },
        });
        if (res.status === 404) return discard(res, "wish.image_not_found");
        if (!res.ok) return discard(res, "source.unavailable");
        if (Number(res.headers.get("content-length") ?? 0) > MEDIA_LIMITS.uploadMaxBytes)
          return discard(res, "media.too_large");
        const bytes = await readCapped(res, MEDIA_LIMITS.uploadMaxBytes);
        if (bytes === undefined) return failed(appError("media.too_large"));
        return ok({ bytes, contentType: res.headers.get("content-type") ?? "" });
      } catch {
        return failed(appError("source.unavailable"));
      }
    },
  };
}

/** Gives up a response we do not read: its body is cancelled, so the connection and its bytes are released. */
function discard(
  res: Response,
  code: "wish.image_not_found" | "source.unavailable" | "media.too_large",
) {
  void res.body?.cancel().catch(() => undefined);
  return failed(appError(code));
}

/** Reads the body up to `limit` bytes. Past it the reader is cancelled and the result is undefined. */
async function readCapped(res: Response, limit: number): Promise<Uint8Array | undefined> {
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return undefined;
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  return bytes;
}
