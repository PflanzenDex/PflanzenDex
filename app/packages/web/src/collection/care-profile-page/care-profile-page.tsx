import { useCallback } from "react";
import type {
  CareProfileChanges,
  CareProfileEntry,
  LightLocation,
  LightZone,
} from "@pflanzendex/core";
import { entityKey, useInvalidate, useQueryClient, useWriteAction } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { sharedLocations, sharedZones } from "../../light";
import { texts } from "@/shared/lib/text-rules/texts";
import { loadCareProfiles, saveCareProfile } from "../care-profile/care-profile-api";
import { CareProfileSectionSkeleton } from "./care-profile-page.skeleton";
import table from "./care-profile-page.de.json";

const ui = texts(table);
import { ProfileList } from "../care-profile/care-profile-list/care-profile-list";

interface Data {
  readonly entries: readonly CareProfileEntry[];
  readonly locations: readonly LightLocation[];
  readonly zones: readonly LightZone[];
}

const KEY = ["collection", "care-profile"] as const;

/**
 * My own care profile of one species (US-BES-09), a section of the species profile (US-QS-14): the catalog value and
 * my deviation side by side, only for the fields a keeper may deviate in (FR-BES-09). The catalog stays untouched; the
 * profile is private (P-05). Targets are chosen from the own locations, never typed (FR-PHA-03). Every save says what
 * changed, a refusal stays visible (P-10). A profile kept from a proposal that was merged into this species shows here too (US-BES-10). It is the content of a page whose title names it, so it has no heading of its own.
 */
export function CareProfileSection(props: {
  api: string;
  token: () => Promise<string | undefined>;
  speciesId: string;
  /** The way out of the form, the same as Back: "Abbrechen" (SG-SHEET-04). */
  onCancel?: () => void;
}) {
  const { api, token, speciesId } = props;
  const again = useInvalidate(KEY);
  const write = useWriteAction(token, again);
  const client = useQueryClient();
  const load = useCallback(
    async (t: string) => {
      const [entries, locations, zones] = await Promise.all([
        loadCareProfiles(api, t),
        sharedLocations(client, api, t),
        sharedZones(client, api, t),
      ]);
      if (!entries.ok) return entries;
      if (!locations.ok) return locations;
      if (!zones.ok) return zones;
      return {
        ok: true as const,
        value: {
          entries: entries.value.filter(
            (e) => e.speciesId === speciesId || e.mergedInto?.speciesId === speciesId,
          ),
          locations: locations.value,
          zones: zones.value,
        },
      };
    },
    [api, speciesId, client],
  );
  const save = (speciesId: string, changes: CareProfileChanges, success: string) =>
    void write.run(
      (t, opts) => saveCareProfile(api, t, { speciesId, changes }, opts),
      success,
      // Set-state on the care profile form (a whole form): the operation only, the changes are the body (US-QS-03).
      entityKey("species", speciesId, "care-profile"),
    );
  return (
    <div className="min-w-0">
      <LoadFrame
        queryKey={KEY}
        fresh
        token={token}
        load={load}
        loadingText={ui("loading")}
        loadingFallback={<CareProfileSectionSkeleton label={ui("loading")} />}
        // The keeper opened a page for it (under a species or a plant): no frame without the skeleton (US-QS-14, DS-57).
        skeletonAtOnce
      >
        {(data: Data) => (
          <ProfileList data={data} write={write} onCancel={props.onCancel} onSave={save} />
        )}
      </LoadFrame>
    </div>
  );
}
