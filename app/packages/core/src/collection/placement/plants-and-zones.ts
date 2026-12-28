// What the light views read first (US-LIC-02, US-LIC-03): my plants, my zones from dim to bright and my care profiles.
import type { LightZone } from "../../light";
import type { CareProfileReader } from "../care-profile/care-profile-types";
import type { SpecimenRow } from "../shared/types";

export interface PlantsAndZonesDependencies {
  readonly specimens: { list(userId: string): Promise<readonly SpecimenRow[]> };
  readonly zones: { list(userId: string): Promise<readonly LightZone[]> };
  /** My care profiles (US-BES-09): their zone comes before the derived one (US-LIC-01). */
  readonly profiles?: CareProfileReader;
}

/** Only the data of the account (P-04). */
export async function plantsAndZones(deps: PlantsAndZonesDependencies, userId: string) {
  const [specimens, allZones, profiles] = await Promise.all([
    deps.specimens.list(userId),
    deps.zones.list(userId),
    deps.profiles?.list(userId) ?? [],
  ]);
  return { specimens, zones: [...allZones].sort((a, b) => a.sortOrder - b.sortOrder), profiles };
}
