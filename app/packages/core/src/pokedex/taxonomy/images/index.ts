// Public interface of the catalog picture backfill (US-POK-03, FR-POK-07): the picture of a species with its Commons file
// page, license and author, found by the job `pokedex.backfill_images` or the operator command, stored apart from the tree.
export { IMAGE_BACKFILL_JOB_TYPE, orderImageBackfill, runImageBackfill } from "./backfill";
export type {
  ImageBackfillDependencies,
  ImageBackfillResult,
  ImageOutcome,
  ImageReport,
  ImageStatus,
} from "./backfill";
export { commonsLicenseName, imageLicenseOf } from "./license";
export { IMAGE_BACKFILL_BATCH } from "./window";
