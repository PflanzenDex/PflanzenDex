import { useCallback, type ReactNode } from "react";
import {
  effectiveProfile,
  zoneDerive,
  zoneLabel,
  type CareProfileEntry,
  type EffectiveProfile,
  type LightLocation,
  type LightZone,
  type Species,
} from "@pflanzendex/core";
import { sharedLocations, sharedZones } from "@/light";
import { useQueryClient } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  isUnknown,
  type Fact,
} from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadCareProfiles } from "../../care-profile/care-profile-api";
import {
  catalogSource,
  dormancyFact,
  ownSource,
  profileFacts,
  sourceOf,
  unknownFact,
  type ProfileFact,
} from "../../plants-screen/plant-layers/plant-layer/plant-care-tab/profile-section/profile-facts";
import { ProfileFactRows } from "../../plants-screen/plant-layers/plant-layer/plant-care-tab/profile-section/profile-fact-rows/profile-fact-rows";
import table from "./species-care.de.json";

const t = texts(table);

/** What the species page gives the care part: the catalog's facts, the one action and the line while nothing is known. */
type Slot = { catalog: readonly Fact[]; edit: ReactNode; nothing: ReactNode };
type Data = {
  entry: CareProfileEntry | null;
  locations: readonly LightLocation[];
  zones: readonly LightZone[];
};

/** The catalog's zone for this account (FR-BES-10), for a species the keeper has no profile of. */
function catalogProfile(species: Species, zones: readonly LightZone[]): EffectiveProfile {
  const derived = zoneDerive(species, zones);
  const catalogZoneId = derived.kind === "zone" ? derived.zone.id : null;
  return effectiveProfile({ species, profile: null, catalogZoneId });
}

/**
 * The light zone that applies: the keeper's own, else the one derived from the light need, else the catalog's standard level.
 * An own zone that is not in the list has no name to show: it reads "unbekannt" and stays the keeper's own (P-08, P-10).
 */
function zoneFact(
  species: Species,
  profile: EffectiveProfile,
  zones: readonly LightZone[],
): ProfileFact {
  const label = t("zone");
  const zone = zones.find((z) => z.id === profile.lightZone.effective);
  if (zone) return { label, value: zoneLabel(zone.name), source: sourceOf(profile.lightZone) };
  if (profile.lightZone.own !== null) return { ...unknownFact(label), source: ownSource() };
  if (species.standardLevel === null) return unknownFact(label);
  return { label, value: t("level", { level: species.standardLevel }), source: catalogSource() };
}

/** A fact of the catalog as a row: known with "Katalog", else "unbekannt" without a source (owner decision 2026-12-23). */
const catalogFact = (fact: Fact): ProfileFact =>
  isUnknown(fact.value)
    ? unknownFact(fact.label)
    : { label: fact.label, value: fact.value, source: catalogSource() };

/** True when the keeper set a light zone, a place or an interval of their own. */
const hasOwn = (p: EffectiveProfile) =>
  [
    p.lightZone,
    p.growthLocation,
    p.dormancyLocation,
    p.wateringGrowthDays,
    p.wateringDormancyDays,
  ].some((layer) => layer.own !== null);

/** The keeper's profile of this species; without one, that of a species which was merged into it. */
const entryFor = (entries: readonly CareProfileEntry[], id: string): CareProfileEntry | null =>
  entries.find((e) => e.speciesId === id) ??
  entries.find((e) => e.mergedInto?.speciesId === id) ??
  null;

function Values({ species, slot, data }: { species: Species; slot: Slot; data: Data }) {
  const { entry, locations, zones } = data;
  const profile = entry?.profile ?? catalogProfile(species, zones);
  const zone = zoneFact(species, profile, zones);
  const catalog = slot.catalog.map(catalogFact);
  const known =
    [zone, dormancyFact(profile), ...catalog].some((f) => f.source !== undefined) ||
    hasOwn(profile);
  if (!known) return <>{slot.nothing}</>;
  const keeper = entry ? profileFacts(entry, locations) : [dormancyFact(profile)];
  return <ProfileFactRows facts={[zone, ...keeper, ...catalog]} />;
}

/**
 * The care values of the species page (US-BES-09, issue 1985): those of the keeper's care profile where there is one, else the
 * catalog's, each marked as on the plant page (Q-128), then the one action. A profile that cannot be read says so with its
 * retry and leaves the action in place (P-10).
 */
export function SpeciesCare(props: {
  api: string;
  token: () => Promise<string | undefined>;
  species: Species;
  slot: Slot;
}) {
  const { api, token, species, slot } = props;
  const client = useQueryClient();
  const load = useCallback(
    async (access: string) => {
      const [entries, locations, zones] = await Promise.all([
        loadCareProfiles(api, access),
        sharedLocations(client, api, access),
        sharedZones(client, api, access),
      ]);
      if (!entries.ok) return entries;
      if (!locations.ok) return locations;
      if (!zones.ok) return zones;
      return {
        ok: true as const,
        value: {
          entry: entryFor(entries.value, species.id),
          locations: locations.value,
          zones: zones.value,
        },
      };
    },
    [api, species.id, client],
  );
  return (
    <Stack>
      <LoadFrame
        // Under the care profile's key, so a save of the profile reads the values again (US-BES-09).
        queryKey={["collection", "care-profile", "species", species.id]}
        token={token}
        load={load}
        loadingText={t("loading")}
        loadingStatus={
          <p role="status" className="text-sm text-muted-foreground">
            {t("loading")}
          </p>
        }
      >
        {(data: Data) => <Values species={species} slot={slot} data={data} />}
      </LoadFrame>
      {slot.edit}
    </Stack>
  );
}
