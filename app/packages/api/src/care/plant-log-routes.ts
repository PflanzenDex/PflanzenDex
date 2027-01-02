// The routes that the logs of an own plant share (US-WAC-01, US-WAC-07, US-VAR-07): the history, a new entry and the
// private photo of an entry. The path names the plant and the entry; an id in the body is refused by name (US-QS-32).
import {
  appError,
  imageReader,
  type ImageReader,
  type ObjectStore,
  type Operation,
  type Result,
} from "@pflanzendex/core";
import type { IdempotencyPostgres } from "@pflanzendex/db";
import type { Context, Hono } from "hono";
import {
  body,
  errorBody,
  imageBody,
  imageFailure,
  write,
  type AuthEnv,
  type Known,
} from "../kernel";

/** HTTP 502: the media storage is not configured, so a photo cannot be read or stored. */
const STORAGE_UNAVAILABLE = 502;

/** The answer of a photo route while the media storage is not configured (TE-05). */
export const storageUnavailable = (c: Context<AuthEnv>) =>
  c.json(errorBody(appError("media.storage_unavailable")), STORAGE_UNAVAILABLE);

export interface PlantLogRoutes<E, A> {
  /** `/specimens/:id/<log>`. */
  readonly path: string;
  /** The log of an own plant; null for a foreign or unknown one. */
  readonly view: (userId: string, specimenId: string) => Promise<object | null>;
  readonly record: Operation<E, A>;
  /**
   * The body fields of `record`: the operation itself when its JSON Schema names them, else an explicit list (a leaf and
   * a variegation event validate in code). The specimen comes from the path.
   */
  readonly fields: Known;
  readonly deps: { readonly idempotency: IdempotencyPostgres };
}

/** `GET` answers the log or 404 (P-04); `POST` adds an entry through its operation (P-03). */
export function plantLogRoutes<E, A>(routes: Hono<AuthEnv>, log: PlantLogRoutes<E, A>): void {
  routes.get(log.path, async (c) => {
    const view = await log.view(c.get("account").id, c.req.param("id") ?? "");
    return view ? c.json(view) : c.json(errorBody(appError("specimen.not_found")), 404);
  });
  routes.post(log.path, async (c) =>
    write(c, log.deps, log.record, {
      input: await body(c, log.fields, { server: { specimenId: c.req.param("id") } }),
      success: 201,
    }),
  );
}

export interface PlantPhotoTarget {
  readonly specimenId: string;
  readonly entryId: string;
  readonly sizes: readonly string[];
}

export interface PlantPhotoRoute {
  /** `/specimens/:id/<log>/:<entry>/photo`. */
  readonly path: string;
  /** The name of the path parameter of the entry. */
  readonly entry: string;
  /** Without a media storage the route answers 502. */
  readonly store: ObjectStore | undefined;
  readonly file: (
    images: ImageReader,
    userId: string,
    target: PlantPhotoTarget,
  ) => Promise<Result<{ readonly bytes: Uint8Array; readonly contentType: string }>>;
}

/** `GET` answers the photo of one entry to the owner only (P-05); `?size=thumb` the 256 px thumbnail (NFR-12). */
export function plantPhotoRoute(routes: Hono<AuthEnv>, photo: PlantPhotoRoute): void {
  const images = photo.store ? imageReader(photo.store) : undefined;
  routes.get(photo.path, async (c) => {
    if (!images) return storageUnavailable(c);
    const r = await photo.file(images, c.get("account").id, {
      specimenId: c.req.param("id") ?? "",
      entryId: c.req.param(photo.entry) ?? "",
      sizes: c.req.queries("size") ?? [],
    });
    if (!r.ok) return imageFailure(c, r.error);
    return imageBody(c, r.value, "private, max-age=3600");
  });
}
