// Distribution of the specimens over the light zones (US-LIC-02, FR-LIC-04): a pure derivation, never stored (P-01).
// The same count will later serve the wishlist prioritization (specimen level, zones 2 to 4 only).
import { lightNeedUnknown, type LightZone } from "../../light";
import type { Species } from "../../catalog";
import { cuttingLight } from "../placement/cutting-light";
import { effectiveZone, zoneOverrides, type ZoneContext } from "../placement/effective-zone";
import { speciesDisplayName } from "../shared/name";
import { distributionHint } from "./distribution-hint";
import type {
  Distribution,
  DistributionCounts,
  DistributionDependencies,
  LightNeedGap,
  UncountedPlant,
  ZonePlant,
} from "./distribution-types";
import { isActive, SPECIMEN_STATUS_CUTTING, type SpecimenRow } from "../shared/types";

type Place = LightZone | "cuttingLight" | "archived" | "unknown";
/** The place of an archived specimen (a distribution category, not the specimen status). */
const ARCHIVED_PLACE = "archived";

/**
 * Where a specimen counts (FR-LIC-02): archive and cutting first (`isActive`, the same rule as in list and cards, US-BES-07), then
 * the effective zone that the card shows too (#592). The lowest zone of the account is the cutting light.
 */
function placeFrom(z: SpecimenRow, k: ZoneContext): Place {
  if (!isActive(z)) return ARCHIVED_PLACE;
  if (z.status === SPECIMEN_STATUS_CUTTING) return "cuttingLight";
  const own = effectiveZone(z, k);
  if (!own) return "unknown";
  return own.zone.id === cuttingLight(k.zones)?.id ? "cuttingLight" : own.zone;
}

const thinnestZones = (zones: readonly { zone: LightZone; count: number }[]): LightZone[] => {
  const counted = zones.reduce((sum, z) => sum + z.count, 0);
  if (counted === 0) return [];
  const smallest = Math.min(...zones.map((z) => z.count));
  return zones.filter((z) => z.count === smallest).map((z) => z.zone);
};

/** The species of a specimen whose zone is unknown because its lux need or default level is missing (US-LIC-01). */
function needGap(species: Species | null | undefined): LightNeedGap | null {
  if (!species || !lightNeedUnknown(species)) return null;
  return { speciesId: species.id, speciesName: speciesDisplayName(species) };
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "de");

const plantOf = (z: SpecimenRow, locationNames: ReadonlyMap<string, string>): ZonePlant => ({
  id: z.id,
  speciesId: z.speciesId,
  name: z.name,
  location: (z.locationId && locationNames.get(z.locationId)) || null,
});

/** Sorts a list of plants by name, in place, and returns it. */
const sorted = <T extends { name: string }>(plants: T[]): T[] => plants.sort(byName);

/** Every plant in its place, as `placeFrom` says; archived ones are only counted (they have their own list). */
function sortIn(rows: readonly SpecimenRow[], context: ZoneContext) {
  const locationNames = new Map(context.locations.map((l) => [l.id, l.name] as const));
  const inZone = new Map<string, ZonePlant[]>();
  const cutting: ZonePlant[] = [];
  const unknown: ZonePlant[] = [];
  const needs = new Map<string, LightNeedGap>();
  let archived = 0;
  for (const z of rows) {
    const place = placeFrom(z, context);
    if (place === ARCHIVED_PLACE) {
      archived += 1;
      continue;
    }
    const plant = plantOf(z, locationNames);
    if (place === "cuttingLight") cutting.push(plant);
    else if (place === "unknown") {
      unknown.push(plant);
      const gap = needGap(context.species.get(z.speciesId));
      if (gap) needs.set(gap.speciesId, gap);
    } else inZone.set(place.id, [...(inZone.get(place.id) ?? []), plant]);
  }
  return { inZone, cutting, unknown, archived, needs };
}

/**
 * Distribution of the specimens of the account over zones 2 to 4. Only the data of the account flows in (P-04). What is
 * not counted (cutting light, archived, zone unknown) is in `notCounted`, and the plants behind every count are listed
 * (`plants` per zone, `cuttingLight`, `uncounted`), so a count never stands without the plants it counts (P-10).
 */
export async function zoneDistribution(
  deps: DistributionDependencies,
  userId: string,
): Promise<Distribution> {
  const [rows, locations, allZones, profiles] = await Promise.all([
    deps.specimens.list(userId),
    deps.locations.list(userId),
    deps.zones.list(userId),
    deps.profiles?.list(userId) ?? [],
  ]);
  const zones = [...allZones].sort((a, b) => a.sortOrder - b.sortOrder);
  const speciesIds = [...new Set(rows.map((z) => z.speciesId))];
  const read = await deps.species.findMany(userId, speciesIds);
  const context: ZoneContext = {
    zones,
    locations,
    species: new Map(speciesIds.map((id, i) => [id, read[i] ?? null] as const)),
    overrides: zoneOverrides(profiles),
  };
  const placed = sortIn(rows, context);
  const counted = zones.slice(1).map((zone) => {
    const plants = sorted(placed.inZone.get(zone.id) ?? []);
    return { zone, count: plants.length, plants };
  });
  const thinnest = thinnestZones(counted);
  const lowest = cuttingLight(zones);
  const cutting = sorted(placed.cutting);
  // A plant stands behind one count only (FX-41.7): the plants of the cutting light are listed with its row, so the uncounted
  // ones are the plants whose zone is unknown. Without a cutting light zone there is no such row, and a cutting is named here (P-10).
  const uncounted: UncountedPlant[] = sorted([
    ...(lowest ? [] : cutting.map((p) => ({ ...p, reason: "cuttingLight" as const }))),
    ...placed.unknown.map((p) => ({ ...p, reason: "zoneUnknown" as const })),
  ]);
  return {
    zones: counted,
    thinnest,
    notCounted: {
      cuttingLight: cutting.length,
      archived: placed.archived,
      zoneUnknown: placed.unknown.length,
    },
    cuttingLight: lowest ? { zone: lowest, count: cutting.length, plants: cutting } : null,
    uncounted,
    lightNeedUnknown: [...placed.needs.values()].sort((a, b) =>
      a.speciesName.localeCompare(b.speciesName, "de"),
    ),
    hint: distributionHint(counted, thinnest),
  };
}

/**
 * The counts of a distribution without the plants behind them: what the AI client reads (US-KI-12). The plant names are
 * free text of the keeper and stay out of the AI read; the numbers are the same as in the app.
 */
export function distributionCounts(d: Distribution): DistributionCounts {
  return {
    zones: d.zones.map(({ zone, count }) => ({ zone, count })),
    thinnest: d.thinnest,
    notCounted: d.notCounted,
    lightNeedUnknown: d.lightNeedUnknown,
    hint: d.hint,
  };
}
