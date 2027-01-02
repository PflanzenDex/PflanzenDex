import {
  catalogDecided,
  catalogList,
  catalogMerge,
  catalogMergeEntries,
  catalogMergePreview,
  catalogReview,
  catalogTakeBack,
} from "@pflanzendex/core";
import {
  EntryMergePostgres,
  IdempotencyPostgres,
  ReviewPostgres,
  SpeciesPostgres,
  type EntryRepointer,
  type SpeciesRepointer,
} from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { body, errorBody, statusFor, write, type AuthEnv } from "../kernel";

/** Paths the sign-in guard (bearer token) must cover. */
export const REVIEW_PATHS = ["/review"] as const;

/** The merge of two approved cultivar entries (US-VAR-03): the preview and the merge itself, for reviewers. */
function bindEntryMerge(
  routes: Hono<AuthEnv>,
  pool: Pool,
  entryRepointers: readonly EntryRepointer[],
): void {
  const reviews = new ReviewPostgres(pool);
  const species = new SpeciesPostgres(pool);
  const entries = new EntryMergePostgres(pool, entryRepointers);
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  routes.get("/review/merge-preview", async (c) => {
    const input = { fromId: c.req.query("fromId"), intoId: c.req.query("intoId") };
    const r = await catalogMergePreview({ reviews, species }, c.get("account").id, input);
    return r.ok ? c.json(r.value) : c.json(errorBody(r.error), statusFor(r.error));
  });
  routes.post("/review/merge-entries", async (c) => {
    const merge = catalogMergeEntries(reviews, species, entries);
    return write(c, deps, merge, { input: await body(c, merge), success: 200 });
  });
}

/**
 * Review of catalog proposals (US-BES-10), for operators and reviewers only (the operations check the role, the
 * database enforces it again, P-04). `repointers` and `entryRepointers` are the ports of the modules that reference
 * species; the composition root passes them in (ADR 0003), so a merge re-points their rows atomically.
 * - GET /review: open proposals and operator batches with issues and duplicate hints
 * - POST /review/:id/decide: approve (`reviewed`) or reject with a reason
 * - POST /review/:id/merge: fold the proposal into an existing species
 * - POST /review/:id/take-back: take an approval back to a proposal, operator only (US-BES-10, Q-165)
 * - GET /review/merge-preview, POST /review/merge-entries: merge two approved cultivar entries (US-VAR-03)
 */
export function reviewRoutes(
  pool: Pool,
  repointers: readonly SpeciesRepointer[] = [],
  entryRepointers: readonly EntryRepointer[] = [],
): Hono<AuthEnv> {
  const review = new ReviewPostgres(pool, repointers);
  const species = new SpeciesPostgres(pool);
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();
  bindEntryMerge(routes, pool, entryRepointers);

  routes.get("/review", async (c) => {
    const r = await catalogList(review, species, c.get("account").id);
    return r.ok ? c.json(r.value) : c.json(errorBody(r.error), statusFor(r.error));
  });
  routes.get("/review/decided", async (c) => {
    const r = await catalogDecided(review, c.get("account").id);
    return r.ok ? c.json(r.value) : c.json(errorBody(r.error), statusFor(r.error));
  });
  routes.post("/review/:id/decide", async (c) => {
    const decide = catalogReview(review, species);
    return write(c, deps, decide, {
      input: await body(c, decide, { server: { id: c.req.param("id") } }),
      success: 200,
    });
  });
  routes.post("/review/:id/merge", async (c) => {
    const merge = catalogMerge(review, species);
    return write(c, deps, merge, {
      input: await body(c, merge, { server: { proposalId: c.req.param("id") } }),
      success: 200,
    });
  });
  routes.post("/review/:id/take-back", async (c) => {
    const takeBack = catalogTakeBack(review);
    return write(c, deps, takeBack, {
      input: await body(c, takeBack, { server: { id: c.req.param("id") } }),
      success: 200,
    });
  });
  return routes;
}
