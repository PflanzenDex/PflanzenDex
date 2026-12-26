// Species compared by difficulty (US-BES-05): one row per species with at least one active specimen, easiest first.
// Pure derivation, never stored (P-01). A value the catalog does not know stays `null` ("unbekannt", P-08).
import { lightNeedUnknown, zoneDerive, type LightZone } from "../../light";
import { shownSpeciesName, speciesDisplayName } from "../shared/name";
import { isActive, type SpeciesSource, type SpecimenRow } from "../shared/types";
import type { CareProfile, CareProfileReader } from "../care-profile/care-profile-types";

export interface DifficultyRow {
  readonly speciesId: string;
  readonly speciesName: string;
  readonly botanicalName: string;
  /** The family of the species for the meta line of its row (US-QS-32, SG-LIST-03); `null` = unknown (P-08). */
  readonly familyGerman: string | null;
  readonly familyLatin: string | null;
  /** My zone of the care profile, else the zone derived from the lux demand; `null` = unknown (no adult zone). */
  readonly zone: LightZone | null;
  /** Where the zone comes from (US-BES-09); `null` when the zone is unknown. */
  readonly zoneSource: "profile" | "species" | null;
  /** No zone of my own and the lux need or default level is unknown: the next step is "Lichtbedarf eintragen" (US-LIC-01). */
  readonly lightNeedUnknown: boolean;
  readonly wateringHint: string | null;
  /** My watering intervals in days from the care profile (US-BES-09); `null` without any. */
  readonly ownWatering: {
    readonly growthDays: number | null;
    readonly dormancyDays: number | null;
  } | null;
  readonly substrate: string | null;
  readonly pruning: string | null;
  /** `null` = unknown (P-08, #1005). */
  readonly successCriteria: string | null;
  /** 1 easy, 2 medium, 3 hard (DM-BES-01); `null` = unknown, never a starting value (P-08). */
  readonly difficulty: number | null;
}

export interface DifficultyOverview {
  readonly rows: readonly DifficultyRow[];
  /** Species of active specimens the account can no longer read (e.g. a re-pointed merged proposal); named, not dropped silently (P-10). */
  readonly unreadable: number;
}

export interface DifficultyDependencies {
  readonly specimens: { list(userId: string): Promise<readonly SpecimenRow[]> };
  readonly species: Pick<SpeciesSource, "findMany">;
  readonly zones: { list(userId: string): Promise<readonly LightZone[]> };
  /** My care profiles (US-BES-09); without it the catalog values apply. */
  readonly profiles?: CareProfileReader;
}

/** The watering intervals of my care profile, `null` when it sets none. */
function ownWatering(p: CareProfile | undefined): DifficultyRow["ownWatering"] {
  if (!p || (p.wateringGrowthDays === null && p.wateringDormancyDays === null)) return null;
  return { growthDays: p.wateringGrowthDays, dormancyDays: p.wateringDormancyDays };
}

/** Unknown difficulty sorts after every known one: it is not "easy" (P-08). */
const UNKNOWN_DIFFICULTY_RANK = 4;
const rank = (d: number | null) => d ?? UNKNOWN_DIFFICULTY_RANK;

/**
 * One row per readable species with an active specimen, sorted by difficulty ascending (unknown last) and then by name. Archived
 * specimens do not count (US-BES-07); a species the account cannot read has no row, but is counted in `unreadable`.
 */
export async function difficultyOverview(
  deps: DifficultyDependencies,
  userId: string,
): Promise<DifficultyOverview> {
  const [specimens, zones, profiles] = await Promise.all([
    deps.specimens.list(userId),
    deps.zones.list(userId),
    deps.profiles?.list(userId) ?? [],
  ]);
  const profileOf = new Map(profiles.map((p) => [p.speciesId, p] as const));
  const ids = [...new Set(specimens.filter(isActive).map((s) => s.speciesId))];
  const found = await deps.species.findMany(userId, ids);
  const rows: DifficultyRow[] = [];
  let unreadable = 0;
  for (const species of found) {
    if (!species) {
      unreadable += 1;
      continue;
    }
    // The soft-leaf flag comes from the catalog; unknown (`null`) does not apply the rule, it is never assumed (US-LIC-01).
    const derived = zoneDerive(
      {
        lightDemandLux: species.lightDemandLux,
        standardLevel: species.standardLevel,
        softLeaf: species.softLeaf,
      },
      zones,
    );
    const profile = profileOf.get(species.id);
    const own = zones.find((z) => z.id === profile?.lightZoneId);
    const zone = own ?? (derived.kind === "zone" ? derived.zone : null);
    rows.push({
      speciesId: species.id,
      speciesName: speciesDisplayName(species),
      botanicalName: species.latinName,
      familyGerman: species.familyGerman,
      familyLatin: species.familyLatin,
      zone,
      zoneSource: own ? "profile" : zone ? "species" : null,
      lightNeedUnknown: zone === null && lightNeedUnknown(species),
      wateringHint: species.wateringHint,
      ownWatering: ownWatering(profile),
      substrate: species.substrate,
      pruning: species.pruning,
      successCriteria: species.successCriteria,
      difficulty: species.difficulty,
    });
  }
  // Ties by the name the row shows: the German name where there is one (US-QS-32, F-0119), then the botanical name.
  rows.sort(
    (a, b) =>
      rank(a.difficulty) - rank(b.difficulty) ||
      shownSpeciesName(a.botanicalName, a.speciesName).localeCompare(
        shownSpeciesName(b.botanicalName, b.speciesName),
        "de",
      ) ||
      a.botanicalName.localeCompare(b.botanicalName, "de"),
  );
  return { rows, unreadable };
}
