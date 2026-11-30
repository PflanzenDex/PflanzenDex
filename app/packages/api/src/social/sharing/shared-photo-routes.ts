import {
  appError,
  friendAccount,
  friendPhotoFile,
  previewPhotoFile,
  type ImageReader,
  type Result,
  type SharedPhotoFile,
} from "@pflanzendex/core";
import { FriendsPostgres, SharingPostgres } from "@pflanzendex/db";
import type { Context } from "hono";
import type { Pool } from "pg";
import { errorBody, statusFor, type AuthEnv } from "../../kernel";
import { sharingPorts } from "./wiring";

/**
 * Sends a shared photo (US-SOZ-04, US-WAC-05). It sets no cache rule of its own, so the answer gets the rule of every
 * answer of the account, `private, no-cache`, and an ETag (`accountEtag`): the browser asks again on every use and a `304`
 * answers only while the share holds. A photo that may be kept for an hour (as the owner's own) would stay in the friend's
 * browser after the keeper withdrew it, against "withdrawing takes effect at once" (P-05).
 */
function sendPhoto(c: Context<AuthEnv>, r: Result<SharedPhotoFile>) {
  if (!r.ok) return c.json(errorBody(r.error), statusFor(r.error));
  return c.body(r.value.bytes as unknown as ArrayBuffer, 200, {
    "content-type": r.value.contentType,
  });
}

const unavailable = (c: Context<AuthEnv>) => {
  const error = appError("media.storage_unavailable");
  return c.json(errorBody(error), statusFor(error));
};

/**
 * `GET /friends/:id/shared/:specimenId/photo[?size=thumb]` (US-SOZ-04, US-WAC-05): the photo of a specimen the friend
 * shares with `Share_Photos`; `:id` is the friendship id, as in `GET /friends/:id/shared`. The object is derived on the
 * server from the specimen, never taken from the client. An id that is none of my friends is 404 `friend.not_found`; every
 * other refusal (no confirmed friendship in the database, "Everything private", the specimen not shared, photos off,
 * archived, unknown) is the one 404 `sharing.photo_not_found`, so nothing leaks (P-05). Without the media store: 502.
 */
export function friendSharedPhotoRoute(pool: Pool, images: ImageReader | undefined) {
  const friends = new FriendsPostgres(pool);
  const sharing = new SharingPostgres(pool);
  const { privacy, facts, photos } = sharingPorts(pool);
  return async (c: Context<AuthEnv>) => {
    if (!images) return unavailable(c);
    const me = c.get("account").id;
    const owner = await friendAccount({ friends }, me, c.req.param("id") ?? "");
    if (owner === null) {
      const error = appError("friend.not_found");
      return c.json(errorBody(error), statusFor(error));
    }
    return sendPhoto(
      c,
      await friendPhotoFile({ sharing, privacy, facts, photos, images }, me, owner, {
        specimenId: c.req.param("specimenId") ?? "",
        sizes: c.req.queries("size") ?? [],
      }),
    );
  };
}

/**
 * `GET /sharing/preview/:specimenId/photo[?size=thumb]` (US-SOZ-04 PV-1): the same photo for the keeper's own preview, by
 * the rules of a friend's read, for the account of the caller only (no friendship, no account id as input).
 */
export function previewPhotoRoute(pool: Pool, images: ImageReader | undefined) {
  const sharing = new SharingPostgres(pool);
  const { privacy, facts, photos } = sharingPorts(pool);
  return async (c: Context<AuthEnv>) => {
    if (!images) return unavailable(c);
    return sendPhoto(
      c,
      await previewPhotoFile({ sharing, privacy, facts, photos, images }, c.get("account").id, {
        specimenId: c.req.param("specimenId") ?? "",
        sizes: c.req.queries("size") ?? [],
      }),
    );
  };
}
