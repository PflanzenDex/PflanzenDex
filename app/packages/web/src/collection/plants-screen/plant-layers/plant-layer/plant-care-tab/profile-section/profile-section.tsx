import { useCallback } from "react";
import type { CareProfileEntry, LightLocation, SpecimenCard } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Quiet } from "../../../../../specimens/cards/parts/parts";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { LayerOpener } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { useQueryClient } from "../../../../../../shared/data";
import { sharedLocations } from "../../../../../../light";
import { loadCareProfiles } from "../../../../../care-profile/care-profile-api";
import { careProfileLayerId } from "../care-profile-layer-id";
import table from "../plant-care-tab.de.json";
import { profileFacts } from "./profile-facts";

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
      loadingStatus={
        <p role="status" className="text-sm text-muted-foreground">
          {t("profile.loading")}
        </p>
      }
    >
      {(data: Facts) =>
        data.entry === null ? (
          <Quiet>{t("profile.unknown")}</Quiet>
        ) : (
          <GroupedList>
            {profileFacts(data.entry, data.locations).map((fact) => (
              // The label stands above its value, and the value takes the whole width of the row (not a trailing cell): at 200 %
              // text a trailing value left the label 92 px and broke it inside its words (M1, SG-TYPE-05, DS-63). The source
              // follows the value as a part of the meta line, which wraps between its parts (`metaParts`).
              <GroupedRow
                key={fact.label}
                title={fact.label}
                meta={
                  <>
                    <span className="text-base text-foreground">{fact.value}</span>
                    {fact.source ? (
                      <>
                        {" · "}
                        {fact.source}
                      </>
                    ) : null}
                  </>
                }
              />
            ))}
          </GroupedList>
        )
      }
    </LoadFrame>
  );
}

/**
 * The section "Pflegeprofil" of the tab "Pflege" (US-BES-09, issue 1968): the values that apply to this plant as fact rows, and the
 * button that opens the own care profile of the species in its sheet, where the editor loads (a layer loads its data only while it
 * is open, US-QS-22). The short line under them says whom the profile applies to (P-05).
 */
export function ProfileSection(props: { card: SpecimenCard; access: PhotoAccess }) {
  const { card } = props;
  return (
    <GroupedList free label={t("profile.title")} level={2} footer={t("profile.hint")}>
      <Stack dense>
        <ProfileFacts card={card} access={props.access} />
        <ControlRow>
          <LayerOpener id={careProfileLayerId(card.id)}>{t("profile.open")}</LayerOpener>
        </ControlRow>
      </Stack>
    </GroupedList>
  );
}
