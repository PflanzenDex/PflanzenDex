// The effective care profile of one species as the care profile view shows it (US-BES-09): the catalog value, my
// deviation and the source of each field. Derived on every request, never stored (P-01).
import type { Species } from "../../catalog";
import { lightNeedUnknown, zoneDerive, type LightZone } from "../../light";
import type { CareProfile } from "../care-profile/care-profile-types";
import { effectiveProfile, type EffectiveProfile } from "../care-profile/effective-profile";

/** The profile as the card shows it, and whether the zone needs the next step (US-LIC-01, P-08, P-09). */
export function profileOf(
  species: Species,
  profile: CareProfile | null,
  zones: readonly LightZone[],
): { readonly profile: EffectiveProfile; readonly lightNeedUnknown: boolean } {
  const effective = effectiveProfile({
    species,
    profile,
    catalogZoneId: catalogZone(species, zones),
  });
  return {
    profile: effective,
    lightNeedUnknown: effective.lightZone.own === null && lightNeedUnknown(species),
  };
}

/** The zone the catalog implies (FR-BES-10); "soft leaf" is not in the catalog, it is never assumed. */
function catalogZone(species: Species, zones: readonly LightZone[]): string | null {
  const d = zoneDerive(
    {
      lightDemandLux: species.lightDemandLux,
      standardLevel: species.standardLevel,
      softLeaf: species.softLeaf,
    },
    zones,
  );
  return d.kind === "zone" ? d.zone.id : null;
}
