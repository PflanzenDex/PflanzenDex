import {
  appError,
  imageReader,
  imageStorage,
  wishImageFile,
  wishStoreImage,
  type ImageDownload,
  type ImageProcessor,
  type ObjectStore,
  type SourceClient,
  wishBought,
  wishBuy,
  wishCandidates,
  wishCreate,
  wishDiscard,
  wishDiscarded,
  wishLinkSpecimen,
  wishRemove,
  wishRename,
  wishReopen,
  wishSetZone,
  wishVisibility,
  wishVisibleList,
  wishZoneUsage,
  type WishRow,
  type ZoneStockSource,
  type ZoneUsage,
} from "@pflanzendex/core";
import { IdempotencyPostgres, WishesPostgres, WishVisibilityPostgres } from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { body, errorBody, readOnly, sharedReads, statusFor, write, type AuthEnv } from "../kernel";

/** Paths the sign-in guard (bearer token) must cover. */
export const WISH_PATHS = ["/wishes"] as const;

/** The zone usage of the wishes for `lightRoutes`: a zone a wish points to is not deleted unnoticed (US-LIC-05). */
export function wishZoneUsageFor(pool: Pool): ZoneUsage {
  return wishZoneUsage({ wishes: new WishesPostgres(pool) });
}

/**
 * The wishlist (US-WUN-01, DM-WUN-01). Reading is a derived view: the open candidates sorted by the stock of their
 * target zone (nothing stored twice, P-01). The stock comes through the port `ZoneStockSource`, which the app root
 * wires (ADR 0003: the wishlist never reaches into the collection). Writing goes only through `wish.create` (P-03,
 * with `Idempotency-Key`). Everything is private to the account (P-04, P-05): a foreign zone looks like an unknown one.
 * Duplicate names that migration 0020 left exempt (FR-WUN-06, #303) are part of the candidate list (`duplicates`) and are
 * repaired through `wish.rename` and `wish.remove_duplicate`, which work only on wishes without a name key.
 * "Bought" (US-WUN-03) goes through `wish.buy`; the bought wishes stay readable as the history (`GET /wishes/bought`).
 * The path to the plant (US-WUN-05): `wish.link_specimen` links a bought wish to the specimen it became, `wish.discard`
 * sets an open wish to discarded; discarded wishes stay readable (`GET /wishes/discarded`, P-10). The way back
 * (US-WUN-03, "Wieder offen"): `POST /wishes/:id/reopen` runs `wish.reopen` (with `Idempotency-Key`, no body) and sets a
 * discarded wish, or a bought wish without a specimen, back to open; an open wish answers `changed: false`, a bought wish
 * with a specimen is 409 `wish.has_specimen`, an unknown or foreign wish 404 `wish.not_found`. It is not an AI operation.
 * The flag "visible to friends as wanted" (DM-TAU-02, US-TAU-05): `GET /wishes/visible-to-friends` lists the IDs of the open
 * wishes that carry it; `POST /wishes/:id/visibility { visible: boolean }` sets or takes it back through
 * `wish.set_visible_to_friends` (with `Idempotency-Key`; 404 `wish.not_found`, 409 `wish.not_open_for_friends`).
 * The target zone of an open wish (US-WUN-01, US-QS-32): `POST /wishes/:id/zone { targetZoneId: string | null }` runs
 * `wish.set_zone` (with `Idempotency-Key`) and sets the zone, or clears it with `null`; the key must be given. The zone the
 * wish has already answers `changed: false`; a zone that is unknown or of another account is 404 `light_zone.not_found`, an
 * unknown or foreign wish 404 `wish.not_found`, a bought or discarded wish 409 `wish.not_open_for_zone`. It is not an AI operation.
 */
export function wishRoutes(
  pool: Pool,
  zoneStock: ZoneStockSource,
  image?: WishImageSources & { media: { store: ObjectStore; processor: ImageProcessor } },
): Hono<AuthEnv> {
  const wishes = new WishesPostgres(pool);
  const create = wishCreate({ wishes });
  const rename = wishRename({ wishes });
  const removeDuplicate = wishRemove({ wishes });
  const visibility = new WishVisibilityPostgres(pool);
  const setVisible = wishVisibility({ visibility });
  const setZone = wishSetZone({ wishes });
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();
  // One read of the open wishes per request for the candidates and the buffer warning (US-WUN-02, NFR-12, `readOnly`).
  const listDeps = { wishes: sharedReads(wishes, "wish", ["open"]), stock: zoneStock };
  routes.get(
    "/wishes/candidates",
    readOnly(async (c) => c.json(await wishCandidates(listDeps, c.get("account").id))),
  );
  routes.post("/wishes", async (c) =>
    write(c, deps, create, {
      input: await body(c),
      success: 201,
      wrapper: (wish: WishRow) => ({ wish }),
    }),
  );
  routes.get("/wishes/bought", async (c) =>
    c.json(await wishBought({ wishes }, c.get("account").id)),
  );
  routes.get("/wishes/discarded", async (c) =>
    c.json(await wishDiscarded({ wishes }, c.get("account").id)),
  );
  routes.post("/wishes/:id/rename", async (c) =>
    write(c, deps, rename, { input: { ...(await body(c)), wishId: c.req.param("id") } }),
  );
  routes.post("/wishes/:id/remove-duplicate", async (c) =>
    write(c, deps, removeDuplicate, { input: { wishId: c.req.param("id") } }),
  );
  routes.get("/wishes/visible-to-friends", async (c) =>
    c.json(await wishVisibleList({ visibility }, c.get("account").id)),
  );
  routes.post("/wishes/:id/visibility", async (c) =>
    write(c, deps, setVisible, { input: { ...(await body(c)), wishId: c.req.param("id") } }),
  );
  routes.post("/wishes/:id/zone", async (c) =>
    write(c, deps, setZone, { input: { ...(await body(c)), wishId: c.req.param("id") } }),
  );
  addOutcomeRoutes(routes, wishes, deps);
  if (image) addImageRoutes(routes, wishes, deps, image);
  else addNoImageRoutes(routes);
  return routes;
}

/**
 * What happens to a wish after it was listed (US-WUN-03, US-WUN-05): "Gekauft" (`wish.buy`), "Verwerfen" (`wish.discard`),
 * "Wieder offen" (`wish.reopen`, the way back from bought or discarded) and the link of a bought wish to its specimen
 * (`wish.link_specimen`). Each is a write with an `Idempotency-Key`.
 */
function addOutcomeRoutes(
  routes: Hono<AuthEnv>,
  wishes: WishesPostgres,
  deps: { idempotency: IdempotencyPostgres },
): void {
  const buy = wishBuy({ wishes });
  const discard = wishDiscard({ wishes });
  const reopen = wishReopen({ wishes });
  const link = wishLinkSpecimen({ wishes });
  routes.post("/wishes/:id/buy", async (c) =>
    write(c, deps, buy, { input: { wishId: c.req.param("id") } }),
  );
  routes.post("/wishes/:id/discard", async (c) =>
    write(c, deps, discard, { input: { wishId: c.req.param("id") } }),
  );
  routes.post("/wishes/:id/reopen", async (c) =>
    write(c, deps, reopen, { input: { wishId: c.req.param("id") } }),
  );
  routes.post("/wishes/:id/specimen", async (c) =>
    write(c, deps, link, { input: { ...(await body(c)), wishId: c.req.param("id") } }),
  );
}

/** What storing a wish image needs (US-WUN-04): the source client for Commons and the downloader of the original. */
export interface WishImageSources {
  readonly sources: SourceClient;
  readonly download: ImageDownload;
}

type ImageDeps = WishImageSources & { media: { store: ObjectStore; processor: ImageProcessor } };

/**
 * `POST /wishes/:id/image` stores a local copy; `GET /wishes/:id/image` serves it to the owner only (P-05), the 256 px
 * thumbnail with `?size=thumb` (NFR-12).
 */
function addImageRoutes(
  routes: Hono<AuthEnv>,
  wishes: WishesPostgres,
  deps: { idempotency: IdempotencyPostgres },
  image: ImageDeps,
): void {
  const store = wishStoreImage({
    wishes,
    sources: image.sources,
    download: image.download,
    storage: imageStorage(image.media),
    newName: randomUUID,
  });
  routes.post("/wishes/:id/image", async (c) =>
    write(c, deps, store, { input: { wishId: c.req.param("id") } }),
  );
  const images = imageReader(image.media.store);
  routes.get("/wishes/:id/image", async (c) => {
    const r = await wishImageFile(
      { wishes, images },
      c.get("account").id,
      c.req.param("id"),
      c.req.queries("size") ?? [],
    );
    if (!r.ok) return c.json(errorBody(r.error), statusFor(r.error));
    return c.body(r.value.bytes as unknown as ArrayBuffer, 200, {
      "content-type": r.value.contentType,
      "cache-control": "private, max-age=3600",
    });
  });
}

/** HTTP 502: the media storage is not configured (the image routes answer with `media.storage_unavailable`). */
const STORAGE_UNAVAILABLE = 502;

/** Without storage or sources the image routes answer 502 `media.storage_unavailable` (the rest of the app is unaffected). */
function addNoImageRoutes(routes: Hono<AuthEnv>): void {
  const unavailable = (c: { json: (b: unknown, s: typeof STORAGE_UNAVAILABLE) => Response }) =>
    c.json(errorBody(appError("media.storage_unavailable")), STORAGE_UNAVAILABLE);
  routes.post("/wishes/:id/image", unavailable);
  routes.get("/wishes/:id/image", unavailable);
}
