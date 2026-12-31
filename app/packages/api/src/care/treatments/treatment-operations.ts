import { treatmentComplete, treatmentPlan } from "@pflanzendex/core";
import { SpecimenPostgres, TreatmentsPostgres } from "@pflanzendex/db";
import type { Pool } from "pg";

/**
 * Planning a treatment and ticking it off (US-BEH-01, US-BEH-03), built once: the app's routes and the AI client's write
 * tools run these same operations with the same clock (KI-R10, FR-KI-14).
 */
export function treatmentOperations(pool: Pool, clock: () => Date) {
  const treatments = new TreatmentsPostgres(pool);
  const specimens = new SpecimenPostgres(pool);
  return {
    plan: treatmentPlan({ treatments, specimens, newId: () => crypto.randomUUID() }),
    complete: treatmentComplete({ treatments, specimens, clock }),
  };
}
