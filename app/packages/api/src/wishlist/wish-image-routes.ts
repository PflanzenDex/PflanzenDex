import {
  imageReader,
  imageStorage,
  wishImageFile,
  wishStoreImage,
  MEDIA_LIMITS,
  type ImageDownload,
  type ImageProcessor,
  type ObjectStore,
  type SourceClient,
} from "@pflanzendex/core";
import { IdempotencyPostgres, WishesPostgres } from "@pflanzendex/db";
import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import {
  errorBody,
  imageBody,
  rateLimited,
  statusFor,
  UPLOAD_GATE,
  write,
  type AuthEnv,
  type UploadGate,
} from "../kernel";
import { pictureHold } from "./wish-picture-hold";

/** What storing a wish image needs (US-WUN-04): the source client for Commons and the downloader of the original. */
export interface WishImageSources {
  readonly sources: SourceClient;
  readonly download: ImageDownload;
  /** The upload gate of the process; tests inject their own (default: the shared gate). */
  readonly gate?: UploadGate | undefined;
}

type ImageDeps = WishImageSources & { media: { store: ObjectStore; processor: ImageProcessor } };

/** The process-wide gate weight of a wish picture fetch: the server fetches up to the upload limit, 3 times (NFR-12, issue 3437). */
const WISH_IMAGE_WEIGHT = 3 * MEDIA_LIMITS.uploadMaxBytes;

/**
 * `POST /wishes/:id/image` stores a local copy; `GET /wishes/:id/image` serves it to the owner only (P-05), the 256 px
 * thumbnail with `?size=thumb` (NFR-12).
 */
export function addImageRoutes(
  routes: Hono<AuthEnv>,
  wishes: WishesPostgres,
  deps: { idempotency: IdempotencyPostgres },
  image: ImageDeps,
): void {
  const gate = image.gate ?? UPLOAD_GATE;
  // The weight is held only while the picture is fetched, decoded and stored (NFR-12, issue 3459): an unknown wish or a
  // Commons refusal reserves nothing. A refused weight answers 429 with Retry-After, as the other gates do.
  routes.post("/wishes/:id/image", async (c) => {
    const hold = pictureHold(image.download, gate, {
      account: c.get("account").id,
      signal: c.req.raw.signal,
      weight: WISH_IMAGE_WEIGHT,
    });
    try {
      const store = wishStoreImage({
        wishes,
        sources: image.sources,
        download: hold.download,
        storage: imageStorage(image.media),
        newName: randomUUID,
      });
      const answer = await write(c, deps, store, { input: { wishId: c.req.param("id") } });
      const retryAfter = hold.refusedAfter();
      return retryAfter === undefined ? answer : rateLimited(c, retryAfter);
    } finally {
      hold.release();
    }
  });
  const images = imageReader(image.media.store);
  routes.get("/wishes/:id/image", async (c) => {
    const r = await wishImageFile(
      { wishes, images },
      c.get("account").id,
      c.req.param("id"),
      c.req.queries("size") ?? [],
    );
    if (!r.ok) return c.json(errorBody(r.error), statusFor(r.error));
    return imageBody(c, r.value, "private, max-age=3600");
  });
}
