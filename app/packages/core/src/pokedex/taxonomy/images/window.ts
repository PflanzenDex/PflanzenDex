import type { ImageCandidate } from "../types";

/**
 * Species per run of the job: three to four requests each, throttled, so a run ends well inside the job lease
 * (`JOB_LIMITS.leaseMs`, 5 min). Starting value, assumption.
 */
export const IMAGE_BACKFILL_BATCH = 25;

/**
 * One slice of the pass over the species without a picture: the next `size` names behind `after` (`null` = the start).
 * When more are left, `orderRest` orders the run behind the last name of the slice, so a pass reaches every species and
 * those without a usable picture never fill the runs for the others.
 */
export interface ImageWindow {
  readonly after: string | null;
  readonly size: number;
  readonly orderRest: (after: string) => Promise<void>;
}

/**
 * The names of this run. The rest is ordered before the first request, so a run that fails cannot end the pass. The
 * names come sorted (`normalizeNames`, the store keeps the order), so the last one is the place to go on from.
 */
export async function imageSlice(
  all: readonly ImageCandidate[],
  window: ImageWindow,
): Promise<readonly ImageCandidate[]> {
  const { after, size } = window;
  const open = after === null ? all : all.filter((c) => c.latinName > after);
  const batch = open.slice(0, size);
  const last = batch.at(-1);
  if (last && open.length > batch.length) await window.orderRest(last.latinName);
  return batch;
}
