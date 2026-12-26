import type { ImageReader, TargetLocationSource } from "@pflanzendex/core";
import type { Hono, MiddlewareHandler } from "hono";
import type { Pool } from "pg";
import { onlyWithConfirmedEmail } from "./account";
import { refuseDemoWrites } from "./demo";
import { featureGate, type FeatureAccess } from "./kernel";
import {
  FEED_PATHS,
  FRIEND_PATHS,
  SHARING_PATHS,
  feedRoutes,
  friendRoutes,
  sharingRoutes,
} from "./social";
import {
  EXCHANGE_PATHS,
  OFFER_PATHS,
  SWAP_PATHS,
  cancelOrphanedSwaps,
  exchangeRoutes,
  offerDependencies,
  offerRoutes,
  swapRoutes,
  swappedSourceFor,
} from "./swap";

// The paths that link accounts: friend codes and requests, offers and swaps. The demo account writes none of them (US-ACC-07).
const LINKING_PATHS: readonly string[] = [
  ...FRIEND_PATHS,
  ...OFFER_PATHS,
  ...EXCHANGE_PATHS,
  ...SWAP_PATHS,
];

/** The modules `social` (friends, sharing, feed) and `swap` (offers, exchange): sign-in guard in front of the paths, then the routes. */
export function bindFriends(
  app: Hono,
  pool: Pool,
  auth: MiddlewareHandler,
  sources: {
    clock?: () => Date;
    targetLocation?: TargetLocationSource;
    features?: FeatureAccess;
    /** Reads the stored photos friends may see (US-WAC-06); without it the photo routes answer 502. */
    images?: ImageReader;
    /** The limit on redeeming a friend code (US-SOZ-01 IL-15); without it nothing is limited, as with `writeLimit`. */
    redeem?: MiddlewareHandler;
  } = {},
) {
  const { clock, targetLocation, features, images, redeem } = sources;
  const gate = features && featureGate(features, "social");
  // Before the sign-in guard: a refused attempt asks the database for nothing, not even for the account (IL-15).
  if (redeem) app.post("/friends/requests", redeem);
  for (const path of [
    ...FRIEND_PATHS,
    ...SHARING_PATHS,
    ...FEED_PATHS,
    ...OFFER_PATHS,
    ...EXCHANGE_PATHS,
    ...SWAP_PATHS,
  ]) {
    app.use(`${path}/*`, auth);
    // Behind the sign-in guard: while "social" is off for the account these paths answer 404 (US-DEV-06).
    if (gate) app.use(`${path}/*`, gate);
    // After the feature gate: a switched-off feature answers 404 first; then the email must be confirmed (US-ACC-01).
    app.use(`${path}/*`, onlyWithConfirmedEmail);
    // After the sign-in guard, so the token is verified: a demo session writes no link to another account (US-ACC-07).
    if (LINKING_PATHS.includes(path)) app.use(`${path}/*`, refuseDemoWrites);
  }
  app.route("/", friendRoutes(pool, clock, cancelOrphanedSwaps(pool), images));
  app.route("/", sharingRoutes(pool, images));
  app.route("/", feedRoutes(pool, clock, swappedSourceFor(pool)));
  const swapOptions = { ...(clock ? { clock } : {}) };
  app.route("/", offerRoutes(pool, swapOptions));
  app.route("/", swapRoutes(pool, clock, targetLocation));
  app.route("/", exchangeRoutes(pool, offerDependencies(pool, swapOptions), clock));
}
