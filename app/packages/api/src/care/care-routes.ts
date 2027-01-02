import {
  appError,
  measurementView,
  measurementPhotoFile,
  MEDIA_LIMITS,
  type ImageProcessor,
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
import { errorBody, body, write, bodyWeight, uploadGate, type AuthEnv } from "../kernel";
import { measurementPhotoFor, photoInput, photoStorage } from "./photo-operation";
import { measurementEditFor, measurementRecordFor } from "./measurement-operations";
import { plantLogRoutes, plantPhotoRoute, storageUnavailable } from "./plant-log-routes";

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

/**
 * A raw photo upload holds 3 × its body, and at least its whole upload limit, in the process-wide gate (NFR-12,
 * issue 3437; at most 3 photos per account). The gate runs first: the body limit reads a chunked body in full, so
 * the bytes must be reserved before it.
 */
const RAW_PHOTO_WEIGHT = {
  factor: 3,
  largest: MEDIA_LIMITS.uploadMaxBytes,
  minimum: MEDIA_LIMITS.uploadMaxBytes,
};
export const photoGate = uploadGate<AuthEnv>((c) => bodyWeight(c, RAW_PHOTO_WEIGHT));

/** The uploaded file of a photo route: the raw body and its content type without parameters. */
export const uploadOf = async (c: Context<AuthEnv>) => ({
  bytes: new Uint8Array(await c.req.arrayBuffer()),
  contentType: (c.req.header("content-type") ?? "").split(";")[0]?.trim() ?? "",
});

/**
 * US-WAC-08: correct, delete and restore a measurement. The path names the measurement (the path decides the target):
 * an id in the body is refused by name (US-QS-32). Writes go through the measurement operations (P-03, with
 * `Idempotency-Key`).
 */
function measurementEditRoutes(
  routes: Hono<AuthEnv>,
  deps: { idempotency: IdempotencyPostgres },
  edit: ReturnType<typeof measurementEditFor>,
): void {
  routes.put("/specimens/:id/measurements/:measurementId", async (c) =>
    write(c, deps, edit.correct, {
      input: await body(c, edit.correct, {
        server: { specimenId: c.req.param("id"), measurementId: c.req.param("measurementId") },
      }),
    }),
  );
  // Answers the removed row: the snapshot the client keeps for the restore.
  // The delete takes no body: a field in one is refused by name, like any write (US-QS-32).
  routes.delete("/specimens/:id/measurements/:measurementId", async (c) =>
    write(c, deps, edit.remove, {
      input: await body(c, [], {
        server: { specimenId: c.req.param("id"), measurementId: c.req.param("measurementId") },
      }),
    }),
  );
  routes.post("/specimens/:id/measurements/restore", async (c) =>
    write(c, deps, edit.restore, {
      // The body is the snapshot of the delete, which names its specimen: the web restore (US-WAC-08, since 0.4.0) sends it
      // whole. The same specimen passes; another one is refused by name.
      input: await body(c, edit.restore, {
        server: { specimenId: c.req.param("id") },
        accepted: ["specimenId"],
      }),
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

  const species = new SpeciesPostgres(pool);
  plantLogRoutes(routes, {
    path: "/specimens/:id/measurements",
    view: (userId, specimenId) =>
      measurementView({ measurements, specimens, species }, userId, specimenId),
    record,
    fields: record,
    deps,
  });
  measurementEditRoutes(routes, deps, edit);
  routes.post("/specimens/:id/measurements/photo", photoGate, photoBodyLimit, async (c) => {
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
  plantPhotoRoute(routes, {
    path: "/specimens/:id/measurements/:measurementId/photo",
    entry: "measurementId",
    store: opt.media?.store,
    file: (images, userId, { entryId, ...target }) =>
      measurementPhotoFile({ measurements, specimens, images }, userId, {
        ...target,
        measurementId: entryId,
      }),
  });
  return routes;
}
