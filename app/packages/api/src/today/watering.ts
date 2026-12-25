import {
  CARE_PHASE_DORMANCY,
  SPECIMEN_STATUS_PLANT,
  carePhasesList,
  isActive,
  localToday,
  speciesDisplayName,
  wateringAhead,
  wateringDue,
  type CarePhase,
  type MeasurementSource,
  type WateringCandidate,
  type WateringDue,
  type WateringPlanned,
} from "@pflanzendex/core";
import {
  CareProfilePostgres,
  SpeciesPostgres,
  SpecimenPostgres,
  WateringPostgres,
} from "@pflanzendex/db";
import type { Pool } from "pg";
import { sharedFindMany, sharedReads } from "../kernel";

/** A plant of the page "Gießen" with what its row shows (US-MON-05 WL-3). */
export interface WateringPlanRow extends WateringPlanned {
  /** The keeper's own name for the plant; `null` = none (DM-BES-03). */
  readonly marker: string | null;
  /** The species as the keeper calls it; `null` = the species is not readable (P-08). */
  readonly speciesName: string | null;
  /** Its scientific name, so the row sets it in italics (SG-TYPE-06); `null` = the species is not readable (P-08). */
  readonly speciesLatinName: string | null;
  /** The most recent photo of a measurement, `null` = none (the row draws the placeholder, SG-PHOTO-02). */
  readonly photo: { readonly url: string } | null;
}

/**
 * The plants with an interval for the phase of today and what the rule needs to judge them (US-MON-05): the interval is the
 * keeper's own entry in the care profile (US-BES-09), the phase is the one of the phase list (FR-MON-03; a species without a
 * dormancy period is always in the growth phase). Cuttings and archived specimens are left out (E-11 decides only the
 * measuring rhythm). Shared reads (NFR-12): the phases and the intervals read the same specimens and profiles once per GET
 * request.
 */
async function wateringBasis(pool: Pool, userId: string, timeZone: string, now: Date) {
  const specimens = sharedReads(new SpecimenPostgres(pool), "specimen", ["list"]);
  const profiles = sharedReads(new CareProfilePostgres(pool), "care-profile", ["list"]);
  const species = sharedFindMany(new SpeciesPostgres(pool), "species");
  const phases = await carePhasesList(
    {
      specimens,
      species,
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
  return { plants, species, candidates, today: localToday(now, timeZone) };
}

/**
 * The plants that are due to be watered today (US-MON-05), for the list in the app and for the reminders. Without an
 * interval nothing is reported and nothing is invented (P-08). `today` is the date in `timeZone` (NFR-08).
 */
export async function wateringDueFor(
  pool: Pool,
  userId: string,
  timeZone: string,
  now: Date,
): Promise<readonly WateringDue[]> {
  const { candidates, today } = await wateringBasis(pool, userId, timeZone, now);
  return wateringDue(candidates, today);
}

/**
 * The plants of the page "Gießen" (US-MON-05 WL-2, WL-3): the plants that are due now or within the next 7 days
 * (`wateringAhead`, owner decision 2026-12-13), by the next watering, each with its own name, its species and its photo. The
 * species and the photos are read once for the plants that are listed (NFR-12); the same rule as `wateringDueFor` decides which
 * plants are due (`inDays` 0 or less).
 */
export async function wateringPlanFor(
  pool: Pool,
  photos: MeasurementSource,
  userId: string,
  when: { timeZone: string; now: Date },
): Promise<readonly WateringPlanRow[]> {
  const { plants, species, candidates, today } = await wateringBasis(
    pool,
    userId,
    when.timeZone,
    when.now,
  );
  const byId = new Map(plants.map((r) => [r.id, r] as const));
  const planned = wateringAhead(candidates, today).flatMap((p) => {
    const row = byId.get(p.specimenId);
    return row ? [{ p, row }] : [];
  });
  const speciesIds = [...new Set(planned.map(({ row }) => row.speciesId))];
  const [found, views] = await Promise.all([
    species.findMany(userId, speciesIds),
    photos.forSpecimens(
      userId,
      planned.map(({ p }) => p.specimenId),
    ),
  ]);
  const names = new Map(speciesIds.map((id, i) => [id, found[i] ?? null] as const));
  return planned.map(({ p, row }) => {
    const photo = views.get(p.specimenId)?.photo ?? null;
    const own = names.get(row.speciesId) ?? null;
    return {
      ...p,
      marker: row.marker,
      speciesName: own ? speciesDisplayName(own) : null,
      speciesLatinName: own?.latinName ?? null,
      photo: photo === null ? null : { url: photo.url },
    };
  });
}
