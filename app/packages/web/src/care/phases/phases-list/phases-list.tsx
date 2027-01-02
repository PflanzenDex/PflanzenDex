import {
  phaseStatus,
  type LightLocation,
  type PhaseStatus,
  type PhasesRow,
} from "@pflanzendex/core";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { PLANTS_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button.with-write";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { texts } from "@/shared/lib/text-rules/texts";
import { locationText } from "../../shared/text";
import { switchGroups, switchedText } from "../phase-groups";
import { Entry, type Confirm } from "./entry/entry";
import table from "./phases-list.de.json";

export type { Confirm };

/** The undo of a bulk move that is held in place for its target location (US-QS-32): what its group shows instead of its button. */
export type GroupUndo = (
  targetLocationId: string,
) => { busy: boolean; onUndo: () => void } | undefined;

const ui = texts(table);

export function Groups(props: {
  rows: readonly PhasesRow[];
  locations: readonly LightLocation[];
  busy: boolean;
  onConfirm: Confirm;
  groupUndo?: GroupUndo | undefined;
}) {
  const groups = switchGroups(props.rows);
  if (groups.length === 0) return null;
  return (
    <Stack>
      {groups.map((g) => {
        const place = locationText(props.locations, g.targetLocationId);
        const undo = props.groupUndo?.(g.targetLocationId);
        if (undo)
          return (
            <UndoRow
              key={g.targetLocationId}
              result={ui("movedResult")}
              subject={ui("groupSubject", { count: g.rows.length, place })}
              busy={undo.busy}
              onUndo={undo.onUndo}
            />
          );
        return (
          <Button
            key={g.targetLocationId}
            type="button"
            variant="secondary"
            size="touch"
            writing={props.busy}
            onClick={() =>
              props.onConfirm(
                g.rows.map((z) => z.specimenId),
                switchedText(g.rows, props.locations),
                g.rows,
              )
            }
          >
            {ui("switchGroup", { count: g.rows.length, place })}
          </Button>
        );
      })}
    </Stack>
  );
}

const SECTIONS: readonly { status: PhaseStatus; title: string }[] = [
  { status: "deviation", title: ui("section.deviation") },
  { status: "location_missing", title: ui("locationMissing") },
  { status: "in_place", title: ui("section.inPlace") },
];

/** Deviations first (US-PHA-02): the server sends the rows in that order, the groups only name it. */
function Sections(props: {
  rows: readonly PhasesRow[];
  locations: readonly LightLocation[];
  busy: boolean;
  onConfirm: Confirm | undefined;
}) {
  const deviations = props.rows.some((z) => phaseStatus(z) === "deviation");
  return (
    <PageSections>
      {!deviations && <p className="text-muted-foreground">{ui("noDeviation")}</p>}
      {SECTIONS.map(({ status, title }) => {
        const rows = props.rows.filter((z) => phaseStatus(z) === status);
        if (rows.length === 0) return null;
        return (
          <section key={status} aria-labelledby={`care-phases-${status}`}>
            <Stack>
              <h2 id={`care-phases-${status}`} className="text-base font-semibold">
                {ui("sectionHeading", { title, count: rows.length })}
              </h2>
              <Stack as="ul">
                {rows.map((z) => (
                  <Entry
                    key={z.specimenId}
                    row={z}
                    locations={props.locations}
                    busy={props.busy}
                    onConfirm={props.onConfirm}
                  />
                ))}
              </Stack>
            </Stack>
          </section>
        );
      })}
    </PageSections>
  );
}

/** The expected phase per specimen. Every view says what to do next (P-09). */
export function PhasesList(props: {
  rows: readonly PhasesRow[];
  locations: readonly LightLocation[];
  busy?: boolean;
  onConfirm?: Confirm;
  groupUndo?: GroupUndo | undefined;
}) {
  const busy = props.busy ?? false;
  if (props.rows.length === 0)
    return (
      <EmptySection text={ui("none")} action={{ label: ui("showAll"), to: PLANTS_MODE_ADDRESS }} />
    );
  return (
    <section aria-labelledby="care-phases-title">
      <Stack>
        {props.onConfirm && (
          <Groups
            rows={props.rows}
            locations={props.locations}
            busy={busy}
            onConfirm={props.onConfirm}
            groupUndo={props.groupUndo}
          />
        )}
        <Sections
          rows={props.rows}
          locations={props.locations}
          busy={busy}
          onConfirm={props.onConfirm}
        />
      </Stack>
    </section>
  );
}
