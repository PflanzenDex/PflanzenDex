import { useCallback } from "react";
import { Link, useLocation } from "react-router";
import type { CareProfileEntry, LightLocation, SpecimenCard } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { SkeletonGroup } from "@/shared/ui/skeleton";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Quiet } from "../../../../../specimens/cards/parts/parts";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { careProfileLink } from "@/shared/patterns/navigation/care-profile-link/care-profile-link";
import { Button } from "@/shared/ui/button";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { useQueryClient } from "../../../../../../shared/data";
import { sharedLocations } from "../../../../../../light";
import { loadCareProfiles } from "../../../../../care-profile/care-profile-api";
import table from "../plant-care-tab.de.json";
import { ProfileFactRows } from "./profile-fact-rows/profile-fact-rows";
import { PROFILE_FACT_COUNT, profileFacts } from "./profile-facts";

const t = texts(table);

type Facts = { entry: CareProfileEntry | null; locations: readonly LightLocation[] };

/** The key of the facts of one species under the care profile's key, so a save of the profile reads them again (US-BES-09). */
const factsKey = (speciesId: string) => ["collection", "care-profile", "facts", speciesId] as const;

/**
 * The values of the care profile that apply to the plant as fact rows with their source, above the action that changes them
 * (issue 1968, Q-128, SG-LIST-04). Each row is plain content: a title, its value and its source as the meta line. A profile that
 * cannot be read says so with its retry (P-10) and leaves the action in place.
 */
function ProfileFacts(props: { card: SpecimenCard; access: PhotoAccess }) {
  const { card, access } = props;
  const client = useQueryClient();
  const load = useCallback(
    async (token: string) => {
      const [entries, locations] = await Promise.all([
        loadCareProfiles(access.api, token),
        sharedLocations(client, access.api, token),
      ]);
      if (!entries.ok) return entries;
      if (!locations.ok) return locations;
      const entry = entries.value.find((e) => e.speciesId === card.speciesId) ?? null;
      return { ok: true as const, value: { entry, locations: locations.value } };
    },
    [access.api, card.speciesId, client],
  );
  return (
    <LoadFrame
      queryKey={factsKey(card.speciesId)}
      token={access.token}
      load={load}
      loadingText={t("profile.loading")}
      // The rows the facts will fill, at once: a tab the keeper opened, and nothing below may move (US-QS-14, DS-52).
      loadingFallback={
        <SkeletonGroup label={t("profile.loading")}>
          <GroupedRowSkeleton rows={PROFILE_FACT_COUNT} />
        </SkeletonGroup>
      }
      skeletonAtOnce
    >
      {(data: Facts) =>
        data.entry === null ? (
          <Quiet>{t("profile.unknown")}</Quiet>
        ) : (
          <ProfileFactRows facts={profileFacts(data.entry, data.locations)} />
        )
      }
    </LoadFrame>
  );
}

/**
 * The section "Pflegeprofil" of the tab "Pflege" (US-BES-09, issue 1968): the values that apply to this plant as fact rows, and the
 * link that pushes the page of the own care profile of the species, where the editor loads. The short line under them says whom the
 * profile applies to (P-05).
 */
export function ProfileSection(props: { card: SpecimenCard; access: PhotoAccess }) {
  const { card } = props;
  const { pathname, search } = useLocation();
  return (
    <GroupedList free label={t("profile.title")} level={2} footer={t("profile.hint")}>
      <Stack dense>
        <ProfileFacts card={card} access={props.access} />
        <ControlRow>
          <Button asChild variant="tinted">
            <Link {...careProfileLink(pathname, search)}>{t("profile.open")}</Link>
          </Button>
        </ControlRow>
      </Stack>
    </GroupedList>
  );
}
