// The care profile view (US-BES-09): per species with an active specimen, or with a deviation, the catalog value and
// my deviation side by side. Derived on every request, never stored (P-01).
import type { LightZone, ZoneStore } from "../../light";
import type { CareProfile, CareProfileReader } from "../care-profile/care-profile-types";
import { effectiveProfile, type EffectiveProfile } from "../care-profile/effective-profile";
import { speciesDisplayName } from "../shared/name";
import { isActive, type SpeciesSource, type SpecimenStore } from "../shared/types";
import { profileOf } from "./profile-of";

export interface CareProfileEntry {
  readonly speciesId: string;
  /**
   * The species' name. For a merged proposal (US-BES-10) it is the name of the species it was merged into, or the Latin
   * name the merge stored when that species is gone for me; every reader gets a name, the merged marker is `mergedInto`.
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
   * had one for the target (P-10, nothing disappears silently). `null` when the target is gone (`merged_target_gone`).
   */
  readonly mergedInto: {
    readonly speciesId: string;
    readonly speciesName: string;
    readonly speciesLatinName: string;
    readonly speciesGermanName: string | null;
  } | null;
  /**
   * What happened to a kept profile of a merged proposal (US-BES-10) or merged cultivar entry (US-VAR-03); the code is
   * worded by the web from its message table, so core holds no UI text. `merged_target_gone`: the target left the
   * catalog for me (taken back, or its creator erased), so only my own values and the stored Latin name remain.
   * `null` for an ordinary entry.
   */
  readonly notice: {
    readonly code: "proposal_merged" | "cultivar_merged" | "merged_target_gone";
  } | null;
}

/** Port: where a merged proposal of mine or a merged cultivar entry went. Implemented by the catalog adapter (ADR 0003). */
export interface MergedSpeciesSource {
  /**
   * `id` is `null` when the target is not visible to me any more (taken back or erased, US-BES-10); `latinName` is the
   * name the merge stored, so the gone target still has a name to show.
   */
  mergedInto(
    userId: string,
    id: string,
  ): Promise<{ id: string | null; latinName: string; cultivar?: boolean } | null>;
}

export interface CareProfileViewDependencies {
  readonly specimens: Pick<SpecimenStore, "list">;
  readonly species: SpeciesSource;
  readonly profiles: CareProfileReader;
  readonly zones: Pick<ZoneStore, "list">;
  /** Without it a profile of an invisible species is skipped; with it one of a merged proposal is shown. */
  readonly merged?: MergedSpeciesSource;
}

const deviation = (p: CareProfile | undefined) =>
  p !== undefined &&
  Object.entries(p).some(([field, value]) => field !== "speciesId" && value !== null);

/**
 * A kept profile whose merge target is gone for me (US-BES-10): the stored Latin name and my own values only. Nothing of
 * the target leaves core here: no id, German name, catalog value or creator (P-05).
 */
function goneEntry(id: string, profile: CareProfile, latinName: string): CareProfileEntry {
  return {
    speciesId: id,
    speciesName: latinName,
    speciesLatinName: latinName,
    speciesGermanName: null,
    activeSpecimens: 0,
    wateringHint: null,
    profile: effectiveProfile({
      species: { dormancyFrom: null, dormancyUntil: null },
      profile,
      catalogZoneId: null,
    }),
    lightNeedUnknown: false,
    deviates: deviation(profile),
    mergedInto: null,
    notice: { code: "merged_target_gone" },
  };
}

/**
 * A profile on a proposal that was merged: shown with the target species, never dropped silently (P-10). When the
 * target is gone for me, the profile stays as `goneEntry`; a cultivar merge whose target is gone shows nothing as before.
 */
async function mergedEntry(
  deps: CareProfileViewDependencies,
  userId: string,
  of: { id: string; profile: CareProfile | null; zones: readonly LightZone[] },
): Promise<CareProfileEntry[]> {
  const { id, profile, zones } = of;
  if (!profile || !deps.merged) return [];
  const target = await deps.merged.mergedInto(userId, id);
  if (!target) return [];
  const species = target.id === null ? null : await deps.species.find(userId, target.id);
  if (!species) return target.cultivar ? [] : [goneEntry(id, profile, target.latinName)];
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
      mergedInto: { speciesId: species.id, speciesName: name, ...names },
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
