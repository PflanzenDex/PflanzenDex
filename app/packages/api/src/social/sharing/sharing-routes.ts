import {
  appError,
  friendCollection,
  friendView,
  sharingList,
  sharingPreview,
  sharingSet,
  sharingSetPhotos,
  sharingSetSpecies,
  type ImageReader,
  type SharedSpecimen,
} from "@pflanzendex/core";
import { FriendsPostgres, IdempotencyPostgres, SharingPostgres } from "@pflanzendex/db";
import type { Context } from "hono";
import { Hono } from "hono";
import type { Pool } from "pg";
import { body, errorBody, statusFor, withoutKey, write, type AuthEnv } from "../../kernel";
import { previewPhotoRoute } from "./shared-photo-routes";
import { forFriend, sharingPorts } from "./wiring";

/**
 * The whitelist of a friend's fact: `repottedAt` stays in core for the feed's "Potted" event and stops here (US-SOZ-04 lists no
 * repot day); `speciesId` stays for the card of the collection (US-SOZ-07) and stops here, so the shared list and the preview
 * keep exactly the facts US-SOZ-04 names.
 */
function withoutInternalFacts(specimens: readonly SharedSpecimen[]) {
  return specimens.map((s) => withoutKey(withoutKey(s, "repottedAt"), "speciesId"));
}

/** Paths the sign-in guard (bearer token) must cover. */
export const SHARING_PATHS = ["/sharing"] as const;

/**
 * What friends see (US-SOZ-04, FR-SOZ-01): private by default, nothing leaves the account without a decision (P-05).
 * - GET /sharing: `{ shared: [{ specimenId, photos }] }`, the keeper's own settings; every other specimen is private
 * - PUT /sharing/specimens/:id `{ share: "private" | "friends", photos? }` (with `Idempotency-Key`): one specimen
 * - PUT /sharing/specimens/:id/photos `{ photos }` (with `Idempotency-Key`): the photo choice of a shared plant only, `{ share,
 *   photos }`; 409 `sharing.not_shared` when the plant is not shared (a stale tab cannot share it again), 404
 *   `specimen.not_found` for a foreign or unknown one (US-SOZ-14 SP-2)
 * - PUT /sharing/species/:id `{ share, photos? }`: every active specimen of the species, `{ changed }`; a shared specimen keeps
 *   its `Share_Photos`, a new share starts with the photo off, and `photos` of the call changes nothing (US-SOZ-14 SP-9)
 * - GET /sharing/preview: `{ everythingPrivate, specimens }`, what friends see of the keeper (PV-1 to PV-10): the same
 *   projection and whitelist as `GET /friends/:id/shared` (no repot day, no species id), read for the caller's own account only.
 *   A variegated plant also carries `variegationEvents` (`{ type, date }` each, never the note or the photo, US-VAR-07)
 * - GET /sharing/preview/:specimenId/photo[?size=thumb]: the photo a friend would get of that specimen, same rules
 * Reading a friend's shares is `GET /friends/:id/shared` (see `friendRoutes`): only the whitelisted facts, only through a
 * confirmed friendship, nothing while the friend switched "Everything private" on.
 */
export function sharingRoutes(pool: Pool, images?: ImageReader): Hono<AuthEnv> {
  const sharing = new SharingPostgres(pool);
  const { lookup, privacy, facts, photos, variegation } = sharingPorts(pool);
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const ops = { sharing, specimens: lookup };
  const set = sharingSet(ops);
  const setSpecies = sharingSetSpecies(ops);
  const setPhotos = sharingSetPhotos(ops);
  const routes = new Hono<AuthEnv>();
  routes.get("/sharing", async (c) => c.json(await sharingList({ sharing }, c.get("account").id)));
  routes.get("/sharing/preview", async (c) => {
    const view = await sharingPreview(
      { sharing, privacy, facts, photos, variegation },
      c.get("account").id,
    );
    return c.json({
      everythingPrivate: view.everythingPrivate,
      specimens: withoutInternalFacts(view.specimens),
    });
  });
  routes.get("/sharing/preview/:specimenId/photo", previewPhotoRoute(pool, images));
  routes.put("/sharing/specimens/:id", async (c) =>
    write(c, deps, set, {
      input: await body(c, set, { server: { specimenId: c.req.param("id") } }),
    }),
  );
  routes.put("/sharing/specimens/:id/photos", async (c) =>
    write(c, deps, setPhotos, {
      input: await body(c, setPhotos, { server: { specimenId: c.req.param("id") } }),
    }),
  );
  routes.put("/sharing/species/:id", async (c) =>
    write(c, deps, setSpecies, {
      input: await body(c, setSpecies, { server: { speciesId: c.req.param("id") } }),
    }),
  );
  return routes;
}

/** `GET /friends/:id/shared`: what the friend with this friendship id shares with the caller (US-SOZ-04). */
export function friendSharedRoute(pool: Pool) {
  const friends = new FriendsPostgres(pool);
  const sharing = new SharingPostgres(pool);
  const { privacy, facts, photos, variegation } = sharingPorts(pool);
  return async (c: Context<AuthEnv>) =>
    forFriend(c, friends, async (me, owner) => {
      const view = await friendView({ sharing, privacy, facts, photos, variegation }, me, owner);
      return c.json({ specimens: withoutInternalFacts(view.specimens) });
    });
}

/**
 * `GET /friends/:id/collection` (US-SOZ-07): the shared collection of the friend with this friendship id as one card per
 * species, with "you have it" from my own collection; `{ friend: { name }, cards }`. A card carries `speciesId` (the page of
 * the species), `speciesLatin`, `speciesGerman`, `specimens`, `cuttings`, `firstCaught`, `iHave`, `photo` (`{ specimenId, version }`
 * of the first specimen whose row shares photos, else null: the address is `/friends/:id/shared/:specimenId/photo?v=`) and
 * `imageUrl` (the catalog picture of the species, else null). Only what the friend shares, only through a confirmed
 * friendship; an id that is not one of my friends is 404 `friend.not_found`.
 */
export function friendCollectionRoute(pool: Pool) {
  const friends = new FriendsPostgres(pool);
  const sharing = new SharingPostgres(pool);
  const { privacy, facts, photos, pictures, mine } = sharingPorts(pool);
  return async (c: Context<AuthEnv>) => {
    const me = c.get("account").id;
    const friend = (await friends.friends(me)).find((f) => f.id === c.req.param("id"));
    if (!friend) {
      const error = appError("friend.not_found");
      return c.json(errorBody(error), statusFor(error));
    }
    const { cards } = await friendCollection(
      {
        sharing,
        privacy,
        facts,
        photos,
        pictures,
        mine,
        report: (message, error) => console.warn(message, error),
      },
      me,
      friend.accountId,
    );
    return c.json({ friend: { name: friend.name }, cards });
  };
}
