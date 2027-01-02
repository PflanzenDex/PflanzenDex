import { treatmentComplete, treatmentCompleteCheck, treatmentPlan } from "@pflanzendex/core";
import { SpecimenPostgres, TreatmentsPostgres } from "@pflanzendex/db";
import type { Pool } from "pg";

/**
 * Planning a treatment and ticking it off (US-BEH-01, US-BEH-03), built once: the app's routes and the AI client's write
 * tools run these same operations with the same clock (KI-R10, FR-KI-14). `complete.check` is what the tick-off would refuse,
 * asked before a draft of the AI client is stored (US-KI-14).
 */
export function treatmentOperations(pool: Pool, clock: () => Date) {
  const treatments = new TreatmentsPostgres(pool);
  const specimens = new SpecimenPostgres(pool);
  const tickOff = { treatments, specimens, clock };
  return {
    plan: treatmentPlan({ treatments, specimens, newId: () => crypto.randomUUID() }),
    complete: { ...treatmentComplete(tickOff), check: treatmentCompleteCheck(tickOff) },
  };
}
