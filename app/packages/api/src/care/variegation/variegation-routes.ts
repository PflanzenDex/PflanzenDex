import {
  appError,
  imageReader,
  variegationPhotoFile,
  variegationView,
  type ImageReader,
} from "@pflanzendex/core";
import { IdempotencyPostgres } from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { body, errorBody, imageBody, statusFor, write, type AuthEnv } from "../../kernel";
import { photoBodyLimit, storageUnavailable, uploadOf, type CareOptions } from "../care-routes";
import { photoStorage } from "../photo-operation";
import { variegationOperations, variegationPhotoInput } from "./variegation-operations";

type Operations = ReturnType<typeof variegationOperations>;
type Deps = { idempotency: IdempotencyPostgres };

/** Stores and reads the photo of an event (US-VAR-07), through the pipeline of the measurement photos (QG-D3). */
function addPhotoRoutes(
  routes: Hono<AuthEnv>,
  ops: Operations,
  deps: Deps,
  media: CareOptions["media"],
): void {
  const images: ImageReader | undefined = media ? imageReader(media.store) : undefined;
  routes.post("/specimens/:id/variegation-events/:eventId/photo", photoBodyLimit, async (c) => {
    if (!media) return storageUnavailable(c);
    const upload = await uploadOf(c);
    const input = variegationPhotoInput(
      {
        specimenId: c.req.param("id"),
        eventId: c.req.param("eventId"),
        replace: c.req.query("replace") === "true" ? true : undefined,
      },
      upload.bytes,
    );
    return write(c, deps, ops.photo(photoStorage(media), upload), { input, success: 201 });
  });
  // For the owner only (P-05). `?size=thumb` answers the 256 px thumbnail for the list (NFR-12).
  routes.get("/specimens/:id/variegation-events/:eventId/photo", async (c) => {
    if (!images) return storageUnavailable(c);
    const r = await variegationPhotoFile({ ...ops.ports, images }, c.get("account").id, {
      specimenId: c.req.param("id"),
      eventId: c.req.param("eventId"),
      sizes: c.req.queries("size") ?? [],
    });
    if (!r.ok) return c.json(errorBody(r.error), statusFor(r.error));
    return imageBody(c, r.value, "private, max-age=3600");
  });
}

/**
 * The variegation events of a plant (US-VAR-07): the history, logging, correcting and removing. Writes go only through
 * the variegation operations (P-03, `Idempotency-Key`); correcting and removing need `confirmed: true`. The path names
 * the target; ids in the body are not read. While the keeper switch is off the history stays readable (P-12, P-10) and
 * writes answer `onboarding.keeper_off`. A foreign or unknown plant answers 404 (P-04).
 */
export function variegationRoutes(pool: Pool, opt: CareOptions = {}): Hono<AuthEnv> {
  const ops = variegationOperations(pool, opt.clock ?? (() => new Date()));
  const deps: Deps = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();

  routes.get("/specimens/:id/variegation-events", async (c) => {
    const view = await variegationView(ops.ports, c.get("account").id, c.req.param("id"));
    return view ? c.json(view) : c.json(errorBody(appError("specimen.not_found")), 404);
  });
  routes.post("/specimens/:id/variegation-events", async (c) =>
    write(c, deps, ops.record, {
      input: { ...(await body(c)), specimenId: c.req.param("id") },
      success: 201,
    }),
  );
  routes.put("/specimens/:id/variegation-events/:eventId", async (c) =>
    write(c, deps, ops.correct, {
      input: {
        ...(await body(c)),
        specimenId: c.req.param("id"),
        eventId: c.req.param("eventId"),
      },
    }),
  );
  routes.delete("/specimens/:id/variegation-events/:eventId", async (c) =>
    write(c, deps, ops.remove, {
      input: {
        ...(await body(c)),
        specimenId: c.req.param("id"),
        eventId: c.req.param("eventId"),
      },
    }),
  );
  addPhotoRoutes(routes, ops, deps, opt.media);
  return routes;
}
