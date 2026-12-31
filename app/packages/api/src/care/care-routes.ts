import {
  appError,
  measurementView,
  measurementPhotoFile,
  MEDIA_LIMITS,
  imageReader,
  type ImageProcessor,
  type ImageReader,
  type ObjectStore,
} from "@pflanzendex/core";
import {
  SpeciesPostgres,
  SpecimenPostgres,
  IdempotencyPostgres,
  MeasurementsPostgres,
} from "@pflanzendex/db";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Pool } from "pg";
import { errorBody, statusFor, body, write, imageBody, type AuthEnv } from "../kernel";
import { measurementPhotoFor, photoInput, photoStorage } from "./photo-operation";
import { measurementEditFor, measurementRecordFor } from "./measurement-operations";

/** HTTP 502: the media storage is not configured, so a photo cannot be read or stored. */
const STORAGE_UNAVAILABLE = 502;
/** HTTP 413: the photo is larger than the upload limit. */
const PAYLOAD_TOO_LARGE = 413;

/** Paths the sign-in guard (bearer token) must cover. */
export const CARE_PATHS = [
  "/specimens/:id/measurements",
  "/specimens/:id/measurements/photo",
  "/specimens/:id/measurements/:measurementId/photo",
] as const;

export type CareOptions = {
  /** The clock for "today" (NFR-08); tests pin it. */
  clock?: () => Date;
  /** Object store and image processing for measurement photos (TE-05); without them the photo route answers 502. */
  media?: { readonly store: ObjectStore; readonly processor: ImageProcessor };
};

/**
 * The photo's own limit (NFR-12, issue 3423): refused before the body is read, with or without a Content-Length. The
 * pipeline checks the real size again.
 */
export const photoBodyLimit = bodyLimit({
  maxSize: MEDIA_LIMITS.uploadMaxBytes,
  onError: (c) => c.json(errorBody(appError("media.too_large")), PAYLOAD_TOO_LARGE),
});

/** The answer of a photo route while the media storage is not configured (TE-05). */
export const storageUnavailable = (c: Context<AuthEnv>) =>
  c.json(errorBody(appError("media.storage_unavailable")), STORAGE_UNAVAILABLE);

/** The uploaded file of a photo route: the raw body and its content type without parameters. */
export const uploadOf = async (c: Context<AuthEnv>) => ({
  bytes: new Uint8Array(await c.req.arrayBuffer()),
  contentType: (c.req.header("content-type") ?? "").split(";")[0]?.trim() ?? "",
});

/**
 * Reads the cleaned photo of a measurement back, for the owner only (US-WAC-05, P-05). `?size=thumb` answers the 256 px
 * thumbnail for tiles and cards (NFR-12); without it the stored copy.
 */
function addPhotoRead(
  routes: Hono<AuthEnv>,
  deps: { measurements: MeasurementsPostgres; specimens: SpecimenPostgres },
  images: ImageReader | undefined,
): void {
  routes.get("/specimens/:id/measurements/:measurementId/photo", async (c) => {
    if (!images) return storageUnavailable(c);
    const r = await measurementPhotoFile({ ...deps, images }, c.get("account").id, {
      specimenId: c.req.param("id"),
      measurementId: c.req.param("measurementId"),
      sizes: c.req.queries("size") ?? [],
    });
    if (!r.ok) return c.json(errorBody(r.error), statusFor(r.error));
    return imageBody(c, r.value, "private, max-age=3600");
  });
}

/**
 * US-WAC-08: correct, delete and restore a measurement. The path names the measurement; ids in the body are not read
 * (the path decides the target). Writes go through the measurement operations (P-03, with `Idempotency-Key`).
 */
function measurementEditRoutes(
  routes: Hono<AuthEnv>,
  deps: { idempotency: IdempotencyPostgres },
  edit: ReturnType<typeof measurementEditFor>,
): void {
  routes.put("/specimens/:id/measurements/:measurementId", async (c) =>
    write(c, deps, edit.correct, {
      input: {
        ...(await body(c)),
        specimenId: c.req.param("id"),
        measurementId: c.req.param("measurementId"),
      },
    }),
  );
  // Answers the removed row: the snapshot the client keeps for the restore.
  routes.delete("/specimens/:id/measurements/:measurementId", async (c) =>
    write(c, deps, edit.remove, {
      input: { specimenId: c.req.param("id"), measurementId: c.req.param("measurementId") },
    }),
  );
  routes.post("/specimens/:id/measurements/restore", async (c) =>
    write(c, deps, edit.restore, {
      input: { ...(await body(c)), specimenId: c.req.param("id") },
      success: 201,
    }),
  );
}

/**
 * Measurements of a specimen (US-WAC-01, US-WAC-08). Writing goes only through the measurement operations (P-03, with
 * `Idempotency-Key`); reading returns only measurements of the own account, a foreign or unknown specimen looks the
 * same: 404 (P-04).
 */
export function careRoutes(pool: Pool, opt: CareOptions = {}): Hono<AuthEnv> {
  const specimens = new SpecimenPostgres(pool);
  const measurements = new MeasurementsPostgres(pool);
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const record = measurementRecordFor(pool, opt.clock ?? (() => new Date()));
  const edit = measurementEditFor(pool, opt.clock ?? (() => new Date()));
  const routes = new Hono<AuthEnv>();

  routes.get("/specimens/:id/measurements", async (c) => {
    const a = await measurementView(
      { measurements, specimens, species: new SpeciesPostgres(pool) },
      c.get("account").id,
      c.req.param("id"),
    );
    return a ? c.json(a) : c.json(errorBody(appError("specimen.not_found")), 404);
  });
  routes.post("/specimens/:id/measurements", async (c) =>
    write(c, deps, record, {
      input: { ...(await body(c)), specimenId: c.req.param("id") },
      success: 201,
    }),
  );
  measurementEditRoutes(routes, deps, edit);
  routes.post("/specimens/:id/measurements/photo", photoBodyLimit, async (c) => {
    if (!opt.media) return storageUnavailable(c);
    const upload = await uploadOf(c);
    const photo = measurementPhotoFor(
      pool,
      { storage: photoStorage(opt.media), clock: opt.clock ?? (() => new Date()) },
      upload,
    );
    return write(c, deps, photo, {
      input: photoInput(
        {
          specimenId: c.req.param("id"),
          timeZone: c.req.query("timeZone"),
          date: c.req.query("date"),
          replace: c.req.query("replace") === "true" ? true : undefined,
        },
        upload.bytes,
      ),
      success: 201,
    });
  });
  addPhotoRead(
    routes,
    { measurements, specimens },
    opt.media ? imageReader(opt.media.store) : undefined,
  );
  return routes;
}
