import type {
  CareProfileChanges,
  CareProfileEntry,
  LightLocation,
  LightZone,
} from "@pflanzendex/core";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { ApiError } from "../../../shared/data";
import { CareProfileCard } from "../sections/care-profile-card/care-profile-card";
import { KeptProfileCard } from "../sections/kept-profile-card/kept-profile-card";
import { NextAction, Status, ErrorNotice } from "../../specimens/cards/parts/parts";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { namedSpecies, nameInText } from "@/shared/species-name/species-name";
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
  write: { running: boolean; message: string | null; error: ApiError | null; failures: number };
  onSave: (speciesId: string, changes: CareProfileChanges, success: string) => void;
  /** "Abbrechen" of the form: the way out of the page. */
  onCancel?: (() => void) | undefined;
}) {
  const { data, write } = props;
  const names = data.entries.flatMap(
    (e) => namedSpecies(e.speciesLatinName, e.speciesGermanName) ?? [],
  );
  return (
    <Stack>
      {write.message && <Status>{nameInText(write.message, names)}</Status>}
      {write.error && (
        <ErrorNotice onDismiss={write.error.dismiss}>
          <p>{refusalText(write.error)}</p>
        </ErrorNotice>
      )}
      {data.locations.length === 0 && <NextAction>{ui("noLocation")}</NextAction>}
      {data.entries.length === 0 ? (
        <EmptyState title={ui("empty.title")} description={ui("empty.description")} />
      ) : (
        // Two columns once the list is 42rem wide, so a wide page shows two and the 384px species pane one
        // (the width of the box, not of the window: issue 1182).
        <Columns kind="wideCards" as="ul">
          {data.entries.map((entry) => (
            <li key={entry.speciesId}>
              {entry.notice ? (
                // Every kept profile is read-only, also when its target is gone (US-BES-10): no form on a species I cannot see.
                <KeptProfileCard entry={entry} lists={data} />
              ) : (
                <CareProfileCard
                  entry={entry}
                  lists={data}
                  busy={write.running}
                  failures={write.failures}
                  onSave={(changes, success) => props.onSave(entry.speciesId, changes, success)}
                  onCancel={props.onCancel}
                />
              )}
            </li>
          ))}
        </Columns>
      )}
    </Stack>
  );
}
