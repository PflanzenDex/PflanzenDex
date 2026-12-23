import type {
  CareProfileChanges,
  CareProfileEntry,
  LightLocation,
  LightZone,
} from "@pflanzendex/core";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { ApiError } from "../../../shared/data";
import { CareProfileCard } from "../sections/care-profile-card/care-profile-card";
import { KeptProfileCard } from "../sections/kept-profile-card/kept-profile-card";
import { NextAction, PROFILE_GRID, Status, ErrorNotice } from "../../specimens/cards/parts/parts";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./care-profile-list.de.json";

const ui = texts(table);

export interface ProfileData {
  readonly entries: readonly CareProfileEntry[];
  readonly locations: readonly LightLocation[];
  readonly zones: readonly LightZone[];
}

/** The section body: what was saved or refused, the hint to create a location first, and the card of the species. */
export function ProfileList(props: {
  data: ProfileData;
  write: { running: boolean; message: string | null; error: ApiError | null };
  onSave: (speciesId: string, changes: CareProfileChanges, success: string) => void;
}) {
  const { data, write } = props;
  return (
    <Stack>
      {write.message && <Status>{write.message}</Status>}
      {write.error && (
        <ErrorNotice onDismiss={write.error.dismiss}>
          <p>{refusalText(write.error)}</p>
        </ErrorNotice>
      )}
      {data.locations.length === 0 && <NextAction>{ui("noLocation")}</NextAction>}
      {data.entries.length === 0 ? (
        <EmptyState title={ui("empty.title")} description={ui("empty.description")} />
      ) : (
        <div className="@container">
          <ul className={PROFILE_GRID}>
            {data.entries.map((entry) => (
              <li key={`${entry.speciesId}:${JSON.stringify(entry.profile)}`}>
                {entry.mergedInto ? (
                  <KeptProfileCard entry={entry} lists={data} />
                ) : (
                  <CareProfileCard
                    entry={entry}
                    lists={data}
                    busy={write.running}
                    onSave={(changes, success) => props.onSave(entry.speciesId, changes, success)}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Stack>
  );
}
