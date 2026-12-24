import {
  IMAGE_BACKFILL_BATCH,
  IMAGE_BACKFILL_JOB_TYPE,
  MS_PER_SECOND,
  enqueueJob,
  orderImageBackfill,
  orderOrThrow,
  runImageBackfill,
} from "@pflanzendex/core";
import type {
  CatalogNames,
  ImageReport,
  JobHandlers,
  SourceClient,
  TaxonImageStore,
} from "@pflanzendex/core";
import { JobsPostgres, SpeciesPostgres, TaxonImagesPostgres } from "@pflanzendex/db";
import type { Pool } from "pg";
import { scheduleChecks } from "../taxonomy-job";

/**
 * Whether the picture backfill runs in the api (US-POK-03, FR-POK-07, P-08). It asks foreign servers (Wikipedia, Wikidata,
 * Wikimedia Commons), so it is opt-in everywhere, like the catalog fill: only `TAXON_IMAGES=on` starts it, not setting it
 * keeps it off (no silent network traffic in tests, development or a fresh installation). Any other non-empty value stops
 * the start instead of being read as "off" (P-10): a typo must not hide that the pictures stay missing.
 */
export function taxonImagesEnabled(env: { TAXON_IMAGES?: string | undefined }): boolean {
  const value = (env.TAXON_IMAGES ?? "").trim();
  if (value === "" || value === "off") return false;
  if (value === "on") return true;
  throw new Error(`TAXON_IMAGES must be "on" or "off", got "${value}"`);
}

/**
 * The owner connection: the job reads the approved catalog and writes the shared table (the app role may not). The
 * adapters have the shape of the core ports; `db` and `core` types are separate, so a call joins them here.
 */
export const taxonImageDependencies = (
  pool: Pool,
): { readonly names: CatalogNames; readonly store: TaxonImageStore } => ({
  names: { latinNames: () => new SpeciesPostgres(pool).approvedLatinNames() },
  store: new TaxonImagesPostgres(pool),
});

/** The failures of a run as one line each, for the error that the job runner records (P-10). */
const failuresOf = (reports: readonly ImageReport[]) =>
  reports.flatMap((r) =>
    r.outcome.status === "failed" ? [`${r.latinName}: ${r.outcome.code}`] : [],
  );

/** Orders the run for the species behind `after` of the same pass; one open job per place (idempotent). */
const orderRestOf = (pool: Pool, now: Date) => async (after: string) => {
  const r = await enqueueJob(
    { queue: new JobsPostgres(pool), now: () => now },
    { type: IMAGE_BACKFILL_JOB_TYPE, dedupeKey: `images:after:${after}`, payload: { after } },
  );
  if (!r.ok) throw new Error(r.error.code);
};

/**
 * Handler of the picture backfill job, composed in `main.ts` next to the other job handlers. One run takes one slice of the
 * species without a picture (`IMAGE_BACKFILL_BATCH`, so it ends inside the job lease) and orders the run for the rest, so
 * a pass reaches every species. Each picture is stored as soon as it is found; a species whose source failed is skipped and
 * the job then throws the error codes, so the runner records them and retries with backoff (P-10). A retry only asks
 * species that still have no picture and orders no further run.
 */
export function taxonImageJobHandlers(deps: {
  readonly pool: Pool;
  readonly sources: SourceClient;
  readonly batch?: number;
}): JobHandlers {
  return {
    [IMAGE_BACKFILL_JOB_TYPE]: async (job, now) => {
      const after = job.payload["after"];
      const { reports } = await runImageBackfill({
        ...taxonImageDependencies(deps.pool),
        sources: deps.sources,
        write: true,
        now: () => now,
        window: {
          after: typeof after === "string" ? after : null,
          size: deps.batch ?? IMAGE_BACKFILL_BATCH,
          orderRest: job.attempts > 1 ? () => Promise.resolve() : orderRestOf(deps.pool, now),
        },
      });
      const failures = failuresOf(reports);
      if (failures.length > 0) throw new Error(failures.join("; "));
    },
  };
}

/** Queues the backfill when approved species have no stored picture (first start and every later check); nothing otherwise. */
export function checkTaxonImages(pool: Pool, now: () => Date) {
  return orderImageBackfill({
    ...taxonImageDependencies(pool),
    order: orderOrThrow({ queue: new JobsPostgres(pool), now }),
  });
}

/** The check of the picture backfill runs daily (starting value, assumption). */
const DAY_MS = 24 * 60 * 60 * MS_PER_SECOND;

/**
 * Starts the daily check of `main.ts` when `enabled` (`TAXON_IMAGES=on`), otherwise nothing is ordered and no request leaves.
 * A species without a usable picture is asked again, and the source client keeps "no hit" for a day. A failed check is
 * reported and the next one tries again.
 */
export function scheduleTaxonImageChecks(pool: Pool, enabled: boolean): void {
  if (!enabled) return;
  scheduleChecks(
    () => checkTaxonImages(pool, () => new Date()),
    DAY_MS,
    (error) => console.error("taxon image check failed", error),
  );
}
