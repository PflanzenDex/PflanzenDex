import {
  treatmentDelete,
  treatmentDoneList,
  treatmentHistory,
  treatmentOpenList,
  treatmentReopen,
  treatmentReschedule,
} from "@pflanzendex/core";
import { IdempotencyPostgres, SpecimenPostgres, TreatmentsPostgres } from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { treatmentOperations } from "./treatment-operations";
import { body, errorBody, statusFor, write, type AuthEnv } from "../../kernel";

/** Paths the sign-in guard (bearer token) must cover. */
export const TREATMENT_PATHS = ["/treatments"] as const;

export type TreatmentOptions = {
  /** The clock for "today" (NFR-08); tests pin it. */
  clock?: () => Date;
};

/**
 * Moving the date of one planned treatment and deleting it (US-BEH-01). The app only: neither operation is released to
 * the AI interface.
 */
function bindEdits(routes: Hono<AuthEnv>, pool: Pool) {
  const edits = {
    treatments: new TreatmentsPostgres(pool),
    specimens: new SpecimenPostgres(pool),
  };
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const reschedule = treatmentReschedule(edits);
  const remove = treatmentDelete(edits);
  // The path names the treatment; a body `id` is refused, never taken for the path (US-QS-32).
  routes.put("/treatments/:id/date", async (c) =>
    write(c, deps, reschedule, {
      input: await body(c, reschedule, { server: { id: c.req.param("id") } }),
    }),
  );
  // The web sends no body on DELETE; a body that names fields is refused by name (US-QS-32).
  routes.delete("/treatments/:id", async (c) => {
    const input = await body(c, [], { server: { id: c.req.param("id") } });
    return write(c, deps, remove, { input });
  });
}

/**
 * Treatments (US-BEH-01, US-BEH-02, US-BEH-03). Writing goes only through the operations of `core` (`treatment.plan`,
 * `treatment.complete`, …; P-03, with `Idempotency-Key`); a foreign or unknown specimen or treatment looks the same:
 * 404, and nothing is written (P-04). The list of open treatments, the history per specimen and the done treatments of all plants
 * (`GET /treatments/done`, the segment "Erledigt" of the page "Behandlungen") are read only and derived on every
 * request; `timeZone` (IANA name) decides what "today" is (NFR-08).
 */
export function treatmentRoutes(pool: Pool, opt: TreatmentOptions = {}): Hono<AuthEnv> {
  const { plan, complete } = treatmentOperations(pool, opt.clock ?? (() => new Date()));
  // The undo of "Erledigt" (US-QS-32): the same ports and clock as the tick-off it reverts.
  const reopen = treatmentReopen({
    treatments: new TreatmentsPostgres(pool),
    specimens: new SpecimenPostgres(pool),
    clock: opt.clock ?? (() => new Date()),
  });
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const list = {
    specimens: new SpecimenPostgres(pool),
    treatments: new TreatmentsPostgres(pool),
    clock: opt.clock ?? (() => new Date()),
  };
  const routes = new Hono<AuthEnv>();
  routes.get("/treatments", async (c) => {
    const r = await treatmentOpenList(list, c.get("account").id, c.req.query("timeZone"));
    return r.ok ? c.json({ treatments: r.value }) : c.json(errorBody(r.error), statusFor(r.error));
  });
  // Before `/treatments/:id/...`: the history and the list of all done treatments are fixed paths.
  routes.get("/treatments/done", async (c) => {
    const r = await treatmentDoneList(list, c.get("account").id);
    return r.ok ? c.json({ treatments: r.value }) : c.json(errorBody(r.error), statusFor(r.error));
  });
  routes.get("/treatments/history", async (c) => {
    const r = await treatmentHistory(
      { specimens: list.specimens, treatments: list.treatments },
      c.get("account").id,
      c.req.query("specimenId"),
    );
    return r.ok ? c.json({ treatments: r.value }) : c.json(errorBody(r.error), statusFor(r.error));
  });
  routes.post("/treatments/:id/complete", async (c) =>
    write(c, deps, complete, {
      input: await body(c, complete, { server: { id: c.req.param("id") } }),
    }),
  );
  routes.post("/treatments/:id/reopen", async (c) =>
    write(c, deps, reopen, { input: await body(c, reopen, { server: { id: c.req.param("id") } }) }),
  );
  routes.post("/treatments", async (c) =>
    write(c, deps, plan, { input: await body(c, plan), success: 201 }),
  );
  bindEdits(routes, pool);
  return routes;
}
