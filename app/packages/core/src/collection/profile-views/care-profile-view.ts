// The care profile view (US-BES-09): per species with an active specimen, or with a deviation, the catalog value and
// my deviation side by side. Derived on every request, never stored (P-01).
import type { Species } from "../../catalog";
import { lightNeedUnknown, zoneDerive, type LightZone, type ZoneStore } from "../../light";
import type { CareProfile, CareProfileReader } from "../care-profile/care-profile-types";
import { effectiveProfile, type EffectiveProfile } from "../care-profile/effective-profile";
import { speciesDisplayName } from "../shared/name";
import { isActive, type SpeciesSource, type SpecimenStore } from "../shared/types";

export interface CareProfileEntry {
  readonly speciesId: string;
  /**
   * The species' name. For a merged proposal (US-BES-10) it is the name of the species it was merged into, so every
   * reader gets a name; the merged marker is `mergedInto`.
   */
  readonly speciesName: string;
  /** Both names apart, so the card sets the scientific one in italics (SG-TYPE-08); `null` = no German name (P-08). */
  readonly speciesLatinName: string;
  readonly speciesGermanName: string | null;
  /** Active specimens of the species (archived ones do not count, US-BES-07). */
  readonly activeSpecimens: number;
  /** The catalog's watering hint as text, shown next to the interval; `null` = unknown (P-08). */
  readonly wateringHint: string | null;
  readonly profile: EffectiveProfile;
  /** No zone of my own and the lux need or default level is unknown: the card names "Lichtbedarf eintragen" (US-LIC-01). */
  readonly lightNeedUnknown: boolean;
  /** At least one field deviates from the catalog. */
  readonly deviates: boolean;
  /**
   * Set when the species of this profile was a proposal of mine that a reviewer merged into an existing species
   * (US-BES-10), or a cultivar entry that was merged into another one (US-VAR-03): the profile stayed because I already
   * had one for the target (P-10, nothing disappears silently).
   */
  readonly mergedInto: {
    readonly speciesId: string;
    readonly speciesName: string;
    readonly speciesLatinName: string;
    readonly speciesGermanName: string | null;
  } | null;
  /**
   * What happened to a kept profile of a merged proposal (US-BES-10) or merged cultivar entry (US-VAR-03); the code is
   * worded by the web from its message table, so core holds no UI text. `null` for an ordinary entry.
   */
  readonly notice: { readonly code: "proposal_merged" | "cultivar_merged" } | null;
}

/** Port: where a merged proposal of mine or a merged cultivar entry went. Implemented by the catalog adapter (ADR 0003). */
export interface MergedSpeciesSource {
  mergedInto(
    userId: string,
    id: string,
  ): Promise<{ id: string; latinName: string; cultivar?: boolean } | null>;
}

export interface CareProfileViewDependencies {
  readonly specimens: Pick<SpecimenStore, "list">;
  readonly species: SpeciesSource;
  readonly profiles: CareProfileReader;
  readonly zones: Pick<ZoneStore, "list">;
  /** Without it a profile of an invisible species is skipped; with it one of a merged proposal is shown. */
  readonly merged?: MergedSpeciesSource;
}

/** The profile as the card shows it, and whether the zone needs the next step (US-LIC-01, P-08, P-09). */
function profileOf(
  species: Species,
  profile: CareProfile | null,
  zones: readonly LightZone[],
): Pick<CareProfileEntry, "profile" | "lightNeedUnknown"> {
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

const deviation = (p: CareProfile | undefined) =>
  p !== undefined &&
  Object.entries(p).some(([field, value]) => field !== "speciesId" && value !== null);

/** A profile on a proposal that was merged: shown with the target species, never dropped silently (P-10). */
async function mergedEntry(
  deps: CareProfileViewDependencies,
  userId: string,
  of: { id: string; profile: CareProfile | null; zones: readonly LightZone[] },
): Promise<CareProfileEntry[]> {
  const { id, profile, zones } = of;
  if (!profile || !deps.merged) return [];
  const target = await deps.merged.mergedInto(userId, id);
  if (!target) return [];
  const species = await deps.species.find(userId, target.id);
  if (!species) return [];
  const name = speciesDisplayName(species);
  const names = { speciesLatinName: species.latinName, speciesGermanName: species.germanName };
  return [
    {
      speciesId: id,
      speciesName: name,
      ...names,
      activeSpecimens: 0,
      wateringHint: null,
      ...profileOf(species, profile, zones),
      deviates: deviation(profile),
      mergedInto: { speciesId: target.id, speciesName: name, ...names },
      notice: { code: target.cultivar ? "cultivar_merged" : "proposal_merged" },
    },
  ];
}

export async function careProfileView(
  deps: CareProfileViewDependencies,
  userId: string,
): Promise<readonly CareProfileEntry[]> {
  const [specimens, profiles, zones] = await Promise.all([
    deps.specimens.list(userId),
    deps.profiles.list(userId),
    deps.zones.list(userId),
  ]);
  const active = specimens.filter(isActive);
  const own = new Map(profiles.map((p) => [p.speciesId, p] as const));
  const ids = [...new Set([...active.map((z) => z.speciesId), ...own.keys()])];
  const found = await deps.species.findMany(userId, ids);
  const entries = (
    await Promise.all(
      found.map(async (species, i): Promise<CareProfileEntry[]> => {
        const id = ids[i] as string;
        const profile = own.get(id) ?? null;
        if (!species) return await mergedEntry(deps, userId, { id, profile, zones });
        return [
          {
            speciesId: id,
            speciesName: speciesDisplayName(species),
            speciesLatinName: species.latinName,
            speciesGermanName: species.germanName,
            activeSpecimens: active.filter((z) => z.speciesId === id).length,
            wateringHint: species.wateringHint,
            ...profileOf(species, profile, zones),
            deviates: deviation(profile ?? undefined),
            mergedInto: null,
            notice: null,
          },
        ];
      }),
    )
  ).flat();
  return entries.sort((a, b) => a.speciesName.localeCompare(b.speciesName, "de"));
}
