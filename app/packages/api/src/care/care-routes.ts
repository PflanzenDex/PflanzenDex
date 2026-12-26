import { createHash, randomUUID } from "node:crypto";
import {
  appError,
  measurementView,
  measurementPhoto,
  measurementPhotoFile,
  MEDIA_LIMITS,
  imageReader,
  imageStorage,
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
import { Hono } from "hono";
import type { Pool } from "pg";
import { errorBody, statusFor, body, write, type AuthEnv } from "../kernel";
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
 * Reads the cleaned photo of a measurement back, for the owner only (US-WAC-05, P-05). `?size=thumb` answers the 256 px
 * thumbnail for tiles and cards (NFR-12); without it the stored copy.
 */
function addPhotoRead(
  routes: Hono<AuthEnv>,
  deps: { measurements: MeasurementsPostgres; specimens: SpecimenPostgres },
  images: ImageReader | undefined,
): void {
  routes.get("/specimens/:id/measurements/:measurementId/photo", async (c) => {
    if (!images)
      return c.json(errorBody(appError("media.storage_unavailable")), STORAGE_UNAVAILABLE);
    const r = await measurementPhotoFile({ ...deps, images }, c.get("account").id, {
      specimenId: c.req.param("id"),
      measurementId: c.req.param("measurementId"),
      sizes: c.req.queries("size") ?? [],
    });
    if (!r.ok) return c.json(errorBody(r.error), statusFor(r.error));
    return c.body(r.value.bytes as unknown as ArrayBuffer, 200, {
      "content-type": r.value.contentType,
      "cache-control": "private, max-age=3600",
    });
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
  routes.post("/specimens/:id/measurements/photo", async (c) => {
    if (!opt.media)
      return c.json(errorBody(appError("media.storage_unavailable")), STORAGE_UNAVAILABLE);
    // Refuse before reading when the announced size is already too large (the pipeline checks the real size again).
    if (Number(c.req.header("content-length") ?? 0) > MEDIA_LIMITS.uploadMaxBytes)
      return c.json(errorBody(appError("media.too_large")), PAYLOAD_TOO_LARGE);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const contentType = (c.req.header("content-type") ?? "").split(";")[0]?.trim() ?? "";
    const photo = measurementPhoto({
      measurements,
      specimens,
      storage: imageStorage(opt.media),
      newName: randomUUID,
      clock: opt.clock ?? (() => new Date()),
      upload: { bytes, contentType },
    });
    return write(c, deps, photo, {
      input: {
        specimenId: c.req.param("id"),
        timeZone: c.req.query("timeZone"),
        date: c.req.query("date"),
        replace: c.req.query("replace") === "true" ? true : undefined,
        digest: createHash("sha256").update(bytes).digest("hex"),
      },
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
