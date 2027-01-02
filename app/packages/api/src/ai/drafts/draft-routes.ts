import {
  aiAdoptDraft,
  aiDiscardDraft,
  aiDraftPhoto,
  aiDrafts,
  aiLog,
  type AiLogStore,
  type DraftImages,
  type DraftNameSource,
  type DraftStore,
  type DraftTypes,
  type DiscoverSource,
} from "@pflanzendex/core";
import { IdempotencyPostgres } from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { body, imageBody, imageFailure, readOnly, write, type AuthEnv } from "../../kernel";

/**
 * The keeper's side of drafts and the log (US-KI-09, US-KI-10); the sign-in guard of the web app is applied by the
 * caller. `GET /ai/drafts` is the inbox (also adopted, discarded and expired ones stay viewable);
 * `POST /ai/drafts/:id/adopt` adopts the draft, with `{content}` the keeper's changed version, through the validating
 * operation of the form; `POST /ai/drafts/:id/discard` discards it. `GET /ai/drafts/:id/photo` is
 * the picture an open draft of a measurement photo would attach (US-KI-14; `?size=thumb` its thumbnail). `GET /ai/log` lists what connections did.
 */
export function draftRoutes(
  pool: Pool,
  stores: {
    drafts: DraftStore;
    types: DraftTypes;
    log: AiLogStore;
    /** The account's collection: names a draft's plants, species, location, light zone and pot (issues 3208, 3233, 3407). */
    plants: DraftNameSource;
    /** What adopting an open Discover draft writes (issue 3450). */
    discover: Pick<DiscoverSource, "previewDecisions">;
    /** The photos that wait in a draft (US-KI-14), for the own account only. */
    images: DraftImages;
  },
  clock: () => Date,
): Hono<AuthEnv> {
  const { drafts, types, log } = stores;
  const deps = { drafts, types };
  const writes = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();
  routes.get("/ai/log", async (c) => c.json({ log: await aiLog({ log }, c.get("account").id) }));
  // The previews are for the keeper only: the AI client's list of drafts goes without them.
  const inbox = { ...deps, plants: stores.plants, decisionPreviews: stores.discover };
  // One read scope: a read that several drafts need is sent once (NFR-12, issue 3450).
  routes.get(
    "/ai/drafts",
    readOnly(async (c) => c.json({ drafts: await aiDrafts(inbox, c.get("account").id, clock()) })),
  );
  routes.get("/ai/drafts/:id/photo", async (c) => {
    const r = await aiDraftPhoto(
      { drafts, images: stores.images },
      {
        userId: c.get("account").id,
        id: c.req.param("id"),
        sizes: c.req.queries("size") ?? [],
        now: clock(),
      },
    );
    return r.ok ? imageBody(c, r.value, "no-store") : imageFailure(c, r.error);
  });
  // The validator reads one body field: `content`, the keeper's changed content (`ai.adopt_draft`, US-KI-09).
  routes.post("/ai/drafts/:id/adopt", async (c) =>
    write(c, writes, aiAdoptDraft(deps, clock), {
      input: await body(c, ["content"], { server: { id: c.req.param("id") } }),
    }),
  );
  routes.post("/ai/drafts/:id/discard", async (c) =>
    write(c, writes, aiDiscardDraft(deps, clock), {
      input: await body(c, [], { server: { id: c.req.param("id") } }),
    }),
  );
  return routes;
}
