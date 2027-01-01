import { variegationPhotoFile, variegationView } from "@pflanzendex/core";
import { IdempotencyPostgres } from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { body, write, type AuthEnv } from "../../kernel";
import { photoBodyLimit, photoGate, uploadOf, type CareOptions } from "../care-routes";
import { photoStorage } from "../photo-operation";
import { plantLogRoutes, plantPhotoRoute, storageUnavailable } from "../plant-log-routes";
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
  routes.post(
    "/specimens/:id/variegation-events/:eventId/photo",
    photoGate,
    photoBodyLimit,
    async (c) => {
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
    },
  );
  plantPhotoRoute(routes, {
    path: "/specimens/:id/variegation-events/:eventId/photo",
    entry: "eventId",
    store: media?.store,
    file: (images, userId, { entryId, ...target }) =>
      variegationPhotoFile({ ...ops.ports, images }, userId, { ...target, eventId: entryId }),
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

  plantLogRoutes(routes, {
    path: "/specimens/:id/variegation-events",
    view: (userId, specimenId) => variegationView(ops.ports, userId, specimenId),
    record: ops.record,
    deps,
  });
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
