import type { Context, Hono, MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Pool } from "pg";
import type {
  PhaseLocationSource,
  MeasurementSource,
  ObjectStore,
  ImageProcessor,
  ImageSize,
  ZoneStockSource,
  ProductEntry,
} from "@pflanzendex/core";
import { appError, failed, imageReader, POT_TYPE } from "@pflanzendex/core";
import {
  EquipmentPostgres,
  MeasurementsPostgres,
  TreatmentsPostgres,
  WateringPostgres,
  isDatabaseUnavailable,
} from "@pflanzendex/db";
import { provenanceSourceFor } from "./swap";
import { WISH_PATHS, wishRoutes } from "./wishlist";
import { EQUIPMENT_PATHS, equipmentRoutes } from "./equipment";
import { zoneStockFor } from "./zone-stock";
import { errorBody, runningVersion, statusFor, type FeatureAccess } from "./kernel";
import type { AppOptions } from "./app-options";
import { TokenCheckUnavailable } from "./account";
import {
  CARE_PATHS,
  CARE_PHASES_PATHS,
  TREATMENT_PATHS,
  careRoutes,
  leafRoutes,
  treatmentRoutes,
  carePhasesRoutes,
  measurementSourceFor,
  measuredSourceFor,
  treatmentSourceFor,
  targetLocationFor,
  measurementPhotoSourceFor,
  measurementRecordFor,
  phaseOperations,
} from "./care";
import {
  TODAY_PATHS,
  todayRoutes,
  todayStatusSource,
  wateringOperations,
  type TodayOptions,
} from "./today";
import { discoverRoutes, discoverSourceFor } from "./discover";
import { careWriteSourceFor } from "./ai-care-writes";
import { lightWriteSourceFor } from "./ai-light-writes";
import { collectionReadSourceFor, collectionWriteSourceFor, writeRunnerOf } from "./collection";
import { appAreaReadsFor } from "./ai-collection-reads";

/** The module `care` (measurements, care phases and treatments): sign-in guard in front of the paths, then the routes. */
export function bindCareOne(
  app: Hono,
  pool: Pool,
  auth: MiddlewareHandler,
  opt: {
    clock?: () => Date;
    phaseLocation?: PhaseLocationSource;
    media?: { store: ObjectStore; processor: ImageProcessor };
    measurements?: MeasurementSource;
  },
) {
  for (const path of CARE_PATHS) app.use(path, auth);
  app.route("/", careRoutes(pool, opt));
  // The leaf log is guarded by `/specimens/*` (SPECIMEN_PATHS) already; a second guard would read the account twice (NFR-12).
  app.route("/", leafRoutes(pool, opt));
  for (const path of CARE_PHASES_PATHS) app.use(`${path}/*`, auth);
  app.route("/", carePhasesRoutes(pool, opt));
  for (const path of TREATMENT_PATHS) app.use(`${path}/*`, auth);
  app.route("/", treatmentRoutes(pool, opt));
}

/** The module `today` (TE-07): sign-in guard in front of the path, then the read-only route. */
export function bindToday(app: Hono, pool: Pool, auth: MiddlewareHandler, opt: TodayOptions) {
  for (const path of TODAY_PATHS) app.use(`${path}/*`, auth);
  app.route("/", todayRoutes(pool, opt));
}

/** What "Today" reads from `care` and `wishlist` (US-QS-04): last measurements and the stock per zone, unless tests replace them. */
export function todaySources(pool: Pool, opt: AppOptions) {
  return {
    measurements: opt.measurements ?? measurementSourceFor(pool),
    zoneStock: opt.zoneStock ?? zoneStockFor(pool),
  };
}

/** The module `wishlist`: sign-in guard in front of the paths, then the routes; the stock per zone comes from `collection` unless tests replace it. */
export function bindWishlist(app: Hono, pool: Pool, auth: MiddlewareHandler, opt: AppOptions) {
  for (const path of WISH_PATHS) app.use(`${path}/*`, auth);
  const image = opt.wishImage && opt.media ? { ...opt.wishImage, media: opt.media } : undefined;
  app.route("/", wishRoutes(pool, opt.zoneStock ?? zoneStockFor(pool), image));
}

/** The module `discover` (US-ENT-01): the routes behind the sign-in guard; the stock per zone unless tests replace it. */
export function bindDiscover(app: Hono, pool: Pool, auth: MiddlewareHandler, opt: AppOptions) {
  app.route("/", discoverRoutes(pool, auth, opt.zoneStock ?? zoneStockFor(pool)));
}

/** The module `equipment`: sign-in guard in front of the paths, then the routes (US-EQU-01). */
export function bindEquipment(
  app: Hono,
  pool: Pool,
  auth: MiddlewareHandler,
  opt: {
    zoneStock?: ZoneStockSource | undefined;
    features: FeatureAccess;
    products?: readonly ProductEntry[] | undefined;
  },
) {
  for (const path of EQUIPMENT_PATHS) app.use(`${path}/*`, auth);
  app.route(
    "/",
    equipmentRoutes(pool, opt.zoneStock ?? zoneStockFor(pool), opt.features, opt.products),
  );
}

/** What `care` takes from the app options: clock, location per phase, the media port (photos, US-WAC-06) and the measurements (the rows' photos, US-QS-32). */
export function careOptions(opt: AppOptions) {
  return {
    ...(opt.clock ? { clock: opt.clock } : {}),
    ...(opt.phaseLocation ? { phaseLocation: opt.phaseLocation } : {}),
    ...(opt.media ? { media: opt.media } : {}),
    ...(opt.measurements ? { measurements: opt.measurements } : {}),
  };
}

/** What `care` feeds into the collection: target location, measurements and treatments, unless tests replace them. */
export function careSources(pool: Pool, opt: AppOptions) {
  return {
    targetLocation: opt.targetLocation ?? targetLocationFor(pool),
    measurements: opt.measurements ?? measurementSourceFor(pool),
    measured: measuredSourceFor(pool),
    treatments: opt.treatments ?? treatmentSourceFor(pool),
    provenance: opt.provenance ?? provenanceSourceFor(pool),
  };
}

/** The ports of the app the AI client reads and writes through: the same functions as the app's routes (KI-R10). */
export function aiPorts(
  pool: Pool,
  opt: AppOptions,
  today: Parameters<typeof todayStatusSource>[1],
  features: FeatureAccess,
) {
  const specimens = { clock: opt.clock, ...careSources(pool, opt) };
  const clock = opt.clock ?? (() => new Date());
  return {
    status: todayStatusSource(pool, today),
    photo: measurementPhotoSourceFor(pool, opt.media),
    discover: discoverSourceFor(pool, opt.zoneStock ?? zoneStockFor(pool)),
    collection: collectionReadSourceFor(pool, specimens),
    pots: async (userId: string) =>
      (await new EquipmentPostgres(pool).list(userId)).filter((e) => e.type === POT_TYPE),
    writes: {
      ...collectionWriteSourceFor(pool, specimens, {
        record_measurement: writeRunnerOf(measurementRecordFor(pool, clock), pool),
        record_watering: writeRunnerOf(wateringOperations(pool, clock).water, pool),
      }),
      ...careWriteSourceFor(pool, { clock, phaseLocation: opt.phaseLocation, media: opt.media }),
      ...lightWriteSourceFor(pool),
    },
    treatments: new TreatmentsPostgres(pool),
    moveTargets: phaseOperations(pool, { clock, phaseLocation: opt.phaseLocation }).targets,
    measured: (userId: string, specimenIds: readonly string[]) =>
      new MeasurementsPostgres(pool).listMany(userId, specimenIds),
    draftImages: async (userId: string, name: string, size: ImageSize) =>
      opt.media
        ? imageReader(opt.media.store).read(userId, name, size)
        : failed(appError("media.storage_unavailable")),
    watering: new WateringPostgres(pool),
    areas: appAreaReadsFor(pool, { ...opt, zoneStock: today.zoneStock, features }),
    ...(opt.wishImage ? { sources: opt.wishImage.sources } : {}),
  };
}

/**
 * Failures that no route answered (NFR-12, FR-QG-11, P-10). A database that did not answer in time, or cannot be reached,
 * gets the stable code `system.database_unavailable` (503); any other failure is a server error with the code
 * `system.unexpected`. The cause is logged with the running version (US-DEV-06), never sent.
 */
export function failureAnswer(error: Error | HTTPException, c: Context) {
  if (error instanceof HTTPException) return error.getResponse();
  // The sign-in keys cannot be loaded: the token is neither accepted nor refused, so the keeper stays signed in (US-ACC-01).
  if (error instanceof TokenCheckUnavailable) {
    console.error(error.message);
    const failure = appError("account.token_check_unavailable");
    return c.json(errorBody(failure), statusFor(failure));
  }
  const unavailable = isDatabaseUnavailable(error);
  if (unavailable) console.error("Database unavailable", error.message);
  else console.error(`Request failed (version ${runningVersion()})`, error);
  const failure = appError(unavailable ? "system.database_unavailable" : "system.unexpected");
  return c.json(errorBody(failure), statusFor(failure));
}
