import {
  CARE_PHASE_DORMANCY,
  SPECIMEN_STATUS_PLANT,
  carePhasesList,
  isActive,
  localToday,
  wateringDue,
  type CarePhase,
  type WateringCandidate,
  type WateringDue,
} from "@pflanzendex/core";
import {
  CareProfilePostgres,
  SpeciesPostgres,
  SpecimenPostgres,
  WateringPostgres,
} from "@pflanzendex/db";
import type { Pool } from "pg";
import { sharedFindMany, sharedReads } from "../kernel";

/**
 * The plants that are due to be watered today (US-MON-05), for the list in the app and for the reminders. The interval
 * is the keeper's own entry for the phase of today in the care profile (US-BES-09), the phase is the one of the phase
 * list (FR-MON-03; a species without a dormancy period is always in the growth phase). Without an interval nothing is
 * reported and nothing is invented (P-08). Cuttings and archived specimens are left out (E-11 decides only the measuring
 * rhythm). `today` is the date in `timeZone` (NFR-08).
 */
export async function wateringDueFor(
  pool: Pool,
  userId: string,
  timeZone: string,
  now: Date,
): Promise<readonly WateringDue[]> {
  // Shared reads (NFR-12): the phases and the intervals read the same specimens and profiles once per GET request.
  const specimens = sharedReads(new SpecimenPostgres(pool), "specimen", ["list"]);
  const profiles = sharedReads(new CareProfilePostgres(pool), "care-profile", ["list"]);
  const phases = await carePhasesList(
    {
      specimens,
      species: sharedFindMany(new SpeciesPostgres(pool), "species"),
      profiles,
      // The target locations are not needed here; the phase does not depend on them.
      targets: { phaseLocation: async () => null },
      clock: () => now,
    },
    userId,
    timeZone,
  );
  if (!phases.ok) throw new Error(phases.error.code);
  const phaseOf = new Map(phases.value.map((p) => [p.specimenId, p.phase] as const));
  const own = new Map((await profiles.list(userId)).map((p) => [p.speciesId, p] as const));
  const plants = (await specimens.list(userId)).filter(
    (r) => isActive(r) && r.status === SPECIMEN_STATUS_PLANT,
  );
  const last = await new WateringPostgres(pool).lastWatered(
    userId,
    plants.map((r) => r.id),
  );
  const candidates = plants.map((r): WateringCandidate => {
    const phase: CarePhase = phaseOf.get(r.id) ?? "growth";
    const profile = own.get(r.speciesId);
    return {
      specimenId: r.id,
      name: r.name,
      intervalDays:
        (phase === CARE_PHASE_DORMANCY
          ? profile?.wateringDormancyDays
          : profile?.wateringGrowthDays) ?? null,
      lastWateredOn: last.get(r.id) ?? null,
      since: r.caughtAt,
    };
  });
  return wateringDue(candidates, localToday(now, timeZone));
}
