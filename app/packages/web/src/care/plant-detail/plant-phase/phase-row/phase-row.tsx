import { phaseStatus, type LightLocation, type PhasesRow } from "@pflanzendex/core";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button.with-write";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { PHASE_TEXT, dateText, locationText } from "../../../shared/text";
import { needsSwitch, switchedText } from "../../../phases/phase-groups";
import type { Confirm } from "../../../phases/phases-list/entry/entry-types";
import { LocateAction } from "../../../phases/phases-list/entry/locate-action/locate-action";
import listTable from "../../../phases/phases-list/phases-list.de.json";
import table from "../plant-phase.de.json";

const ui = texts(table);
/** The words of the phase list, so a phase and its place read the same in the grouping and on the plant (SG-COPY-03). */
const list = texts(listTable);

/** The meta line of the phase row: when the next phase starts ("Wachstumsphase ab 01.03.2027"), P-08 when it never does. */
const changeText = (row: PhasesRow): string =>
  row.nextChange === null
    ? ui("noChange")
    : ui("changeFrom", {
        phase: PHASE_TEXT[row.nextChange.phase],
        date: dateText(row.nextChange.date),
      });

/**
 * The second line of the row, only where the place needs a word (issue 1968, Q-36, Q-82): amber where the plant stands away
 * from its target location, neutral where it has no location yet; a plant in place shows no place.
 */
function PlaceLine(props: { row: PhasesRow; locations: readonly LightLocation[] }) {
  const { row, locations } = props;
  const status = phaseStatus(row);
  if (status === "in_place") return null;
  if (row.targetLocationId === null) return <span className="block">{list("noLocation")}</span>;
  const target = list("targetPlace", { place: locationText(locations, row.targetLocationId) });
  if (status === "location_missing") return <span className="block">{target}</span>;
  return (
    <span className="block">
      <Badge variant="warning" className="whitespace-normal">
        {target}
      </Badge>
    </span>
  );
}

/**
 * The care phase of one plant as one flat row (issue 1968, F-0197, SG-HEAD-03, SG-LIST-04): the phase of today as its title,
 * when the next phase starts as its meta line, and no card and no name of the plant, which the page shows as its heading. The
 * place is a second line only where it deviates (`PlaceLine`). The action stands under the row: "Umstellen" where the plant
 * has to move to a known target (US-PHA-03), "Standort setzen" for a plant without a location and without a target (issue 2150).
 */
export function PhaseRow(props: {
  row: PhasesRow;
  locations: readonly LightLocation[];
  busy: boolean;
  onConfirm: Confirm | undefined;
}) {
  const { row, locations } = props;
  const canSwitch = props.onConfirm !== undefined && needsSwitch(row);
  const locate = phaseStatus(row) === "location_missing" && row.targetLocationId === null;
  return (
    <Stack dense>
      <GroupedList>
        <GroupedRow
          title={PHASE_TEXT[row.phase]}
          meta={
            <TextPair as="span">
              <span className="block">{changeText(row)}</span>
              <PlaceLine row={row} locations={locations} />
            </TextPair>
          }
        />
      </GroupedList>
      {canSwitch ? (
        <ControlRow>
          <Button
            type="button"
            variant="tinted"
            writing={props.busy}
            aria-label={list("switchLabel", { name: row.name })}
            onClick={() => props.onConfirm?.([row.specimenId], switchedText([row], locations))}
          >
            {list("switch")}
          </Button>
        </ControlRow>
      ) : null}
      {locate ? (
        <ControlRow>
          <LocateAction row={row} opens={false} />
        </ControlRow>
      ) : null}
    </Stack>
  );
}
