import { Hono } from "hono";
import { cors } from "hono/cors";
import type { Pool } from "pg";
import {
  AI_ENTRY_REPOINTER,
  CAUGHT_SPECIES,
  COLLECTION_ENTRY_REPOINTER,
  COLLECTION_REPOINTERS,
  WISHLIST_ENTRY_REPOINTER,
} from "@pflanzendex/db";
import { ALL_FEATURES, imageReader } from "@pflanzendex/core";
import {
  OPERATOR_PATHS,
  accountRoutes,
  authentication,
  operatorRoutes,
  redeemGuard,
  registrationRoutes,
  signOutRoutes,
  unlockRoutes,
  type TokenVerifier,
} from "./account";
import {
  CARE_PROFILE_PATHS,
  SPECIMEN_PATHS,
  careProfileRoutes,
  careProfileZoneUsageFor,
  specimenLocationReleaseFor,
  specimenLocationUsageFor,
  specimenZoneUsageFor,
  specimenRoutes,
} from "./collection";
import {
  CORRECTION_PATHS,
  GAP_PATHS,
  SPECIES_PATHS,
  REVIEW_PATHS,
  correctionRoutes,
  gapRoutes,
  speciesRoutes,
  reviewRoutes,
} from "./catalog";
import { wishZoneUsageFor } from "./wishlist";
import { equipmentLocationUsageFor, equipmentZoneUsageFor } from "./equipment";
import { bindFriends } from "./friends-bindings";
import { readLaneScope } from "./media/read-lane";
import {
  accountEtag,
  featureAccess,
  redeemGate,
  requestBodyLimit,
  writeLimit,
  type FeatureAccess,
} from "./kernel";
import { OWN_BODY_LIMITS } from "./own-body-limits";
import { bindHealth } from "./health";
import { LIGHT_PATHS, lightRoutes } from "./light";
import { POKEDEX_PATHS, pokedexRoutes } from "./pokedex";
import { achievementsRoutes, growthFigureSourceFor } from "./achievements";
import { monitoringRoutes } from "./monitoring";
import { deletionRoutes, exportRoutes, operatorDeletionRoutes } from "./privacy";
import { aiAccessRoutes } from "./ai";
import type { AppOptions } from "./app-options";
import {
  bindCareOne,
  bindDiscover,
  bindEquipment,
  bindToday,
  bindWishlist,
  careOptions,
  careSources,
  aiPorts,
  failureAnswer,
  todaySources,
} from "./app-bindings";
import { targetLocationFor } from "./care";
import { demoRoutes, guardDemoAccount, reviewerWithDemo } from "./demo";

export type { AppOptions } from "./app-options";

/** The module `account`: registration (before the guard, no account yet), the guard itself, own account, operator area. */
function bindAccount(
  app: Hono,
  verifier: TokenVerifier,
  pool: Pool,
  opt: AppOptions & { access: FeatureAccess },
) {
  const auth = authentication(
    verifier,
    pool,
    opt.invitationOnly === undefined ? {} : { invitationOnly: opt.invitationOnly },
  );
  guardDemoAccount(app);
  app.route(
    "/",
    registrationRoutes(
      pool,
      verifier,
      opt.redeemLimit ? redeemGate(opt.redeemLimit) : undefined,
      opt.invitationOnly,
    ),
  );
  // `/account/*` also matches `/account` itself: one registration guards both (NFR-12).
  app.use("/account/*", auth);
  app.route("/account", accountRoutes(pool, opt.access));
  app.route("/account", exportRoutes(pool, opt.media?.store, opt.accountExport));
  app.route("/account", deletionRoutes(pool, opt.clock));
  app.route("/account", signOutRoutes(pool, opt.identitySessions));
  for (const path of OPERATOR_PATHS) app.use(`${path}/*`, auth);
  app.route("/", operatorRoutes(pool, opt.clock));
  app.route("/", operatorDeletionRoutes(pool, opt.clock));
  return auth;
}

/** The protected routes of all modules behind the sign-in guard. */
function bindApi(app: Hono, opt: AppOptions, reviewer: TokenVerifier, pool: Pool) {
  const features = featureAccess(pool, opt.features ?? ALL_FEATURES);
  // The stored photo reads of a request are held until its answer has been sent (NFR-12, issue 3459). Registered before the
  // ETag, so its leases end after the ETag has read the answer.
  app.use("*", readLaneScope());
  // Every answer of the account may be asked again with its ETag (NFR-12, issue 1244); registered first, so it wraps all
  // protected routes and not the public health routes, which answer before it.
  app.use("*", accountEtag());
  const auth = bindAccount(app, reviewer, pool, { ...opt, access: features });
  for (const path of LIGHT_PATHS) app.use(`${path}/*`, auth);
  app.route(
    "/",
    lightRoutes(
      pool,
      [
        careProfileZoneUsageFor(pool),
        specimenZoneUsageFor(pool),
        wishZoneUsageFor(pool),
        equipmentZoneUsageFor(pool),
      ],
      [specimenLocationUsageFor(pool), equipmentLocationUsageFor(pool)],
      [specimenLocationReleaseFor()],
    ),
  );
  for (const path of SPECIES_PATHS) app.use(`${path}/*`, auth);
  app.route("/", speciesRoutes(pool, CAUGHT_SPECIES));
  for (const path of REVIEW_PATHS) app.use(`${path}/*`, auth);
  const entries = [COLLECTION_ENTRY_REPOINTER, WISHLIST_ENTRY_REPOINTER, AI_ENTRY_REPOINTER];
  app.route("/", reviewRoutes(pool, COLLECTION_REPOINTERS, entries));
  for (const path of GAP_PATHS) app.use(path, auth);
  app.route("/", gapRoutes(pool));
  for (const path of CORRECTION_PATHS) app.use(`${path}/*`, auth);
  app.route("/", correctionRoutes(pool));
  for (const path of SPECIMEN_PATHS) app.use(`${path}/*`, auth);
  const cardSources = { ...careSources(pool, opt), growth: growthFigureSourceFor(pool) };
  app.route("/", specimenRoutes(pool, { clock: opt.clock, ...cardSources }));
  for (const path of POKEDEX_PATHS) app.use(`${path}/*`, auth);
  app.route("/", pokedexRoutes(pool));
  bindDiscover(app, pool, auth, opt);
  app.route("/", achievementsRoutes(pool, auth, opt.clock));
  app.route("/", unlockRoutes(pool, auth, features, opt));
  app.route("/", monitoringRoutes(pool, auth, opt.clock));
  for (const path of CARE_PROFILE_PATHS) app.use(`${path}/*`, auth);
  app.route("/", careProfileRoutes(pool));
  bindWishlist(app, pool, auth, opt);
  bindEquipment(app, pool, auth, { zoneStock: opt.zoneStock, features, products: opt.products });
  const clock = opt.clock ? { clock: opt.clock } : {};
  bindFriends(app, pool, auth, {
    ...clock,
    ...(opt.redeemLimit ? { redeem: redeemGuard(reviewer, redeemGate(opt.redeemLimit)) } : {}),
    targetLocation: opt.targetLocation ?? targetLocationFor(pool),
    features,
    ...(opt.media ? { images: imageReader(opt.media.store) } : {}),
  });
  const care = careOptions(opt);
  bindCareOne(app, pool, auth, care);
  const today = { ...care, ...todaySources(pool, opt) };
  bindToday(app, pool, auth, today);
  const ai = opt.ai && { version: opt.version, ...opt.ai, features };
  app.route("/", aiAccessRoutes(pool, auth, ai, aiPorts(pool, opt, today, features)));
}

export function createApp(opt: AppOptions = {}): Hono {
  const { version = "unknown", commit = "unknown" } = opt;
  const app = new Hono();
  app.onError((error, c) => failureAnswer(error, c));
  if (opt.webOrigin)
    app.use(
      "*",
      cors({
        origin: opt.webOrigin,
        allowHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
        exposeHeaders: ["Content-Disposition", "X-Missing-Photos", "X-Photo-Count"],
      }),
    );
  if (opt.writeLimit) app.use("*", writeLimit(opt.writeLimit));
  // NFR-12 (issue 3423): no route without an own limit reads a body above the default limit, before any route runs.
  app.use("*", requestBodyLimit({ own: OWN_BODY_LIMITS }));
  bindHealth(app, { pool: opt.pool, version, commit, storage: opt.media !== undefined });
  if (opt.demo) app.route("/", demoRoutes(opt.demo));
  const reviewer = opt.reviewer && reviewerWithDemo(opt.reviewer, opt.demo);
  if (reviewer && opt.pool) bindApi(app, opt, reviewer, opt.pool);
  return app;
}
