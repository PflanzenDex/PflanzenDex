import type { LightLocation, SpecimenHint } from "@pflanzendex/core";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import { CARD, NextAction } from "../../../specimens/cards/parts/parts";
import { LocateControl } from "../../../markers/locate/locate-control/locate-control";
import table from "./hint-card.de.json";

const ui = texts(table);

/** Where a hint is fixed: the app wires the target to a tab (the modules do not know each other). */
export type HintTarget = "collection" | "light";

/** Hints with a link to the place that fixes them; "location missing" is fixed right here (US-PHA-03). */
const ACTION: Partial<Record<SpecimenHint["kind"], { target: HintTarget; label: string }>> = {
  species_missing: { target: "collection", label: ui("toCollection") },
  location_without_zone: { target: "light", label: ui("manageLocations") },
};

/** A hint of the section "Fehlt noch": the warning tokens say it needs a step, the text says which (US-QS-14). */
const HOST_CARD =
  "grid min-w-0 content-start break-words rounded-card bg-warning p-3 text-warning-foreground shadow-elevation-1";

export function HintCard(props: {
  host: boolean;
  hint: SpecimenHint;
  locations: readonly LightLocation[];
  busy: boolean;
  onOpen: (t: HintTarget) => void;
  onLocate: (specimenId: string, locationId: string, success: string) => void;
}) {
  const { hint: h } = props;
  const action = ACTION[h.kind];
  return (
    <div className={props.host ? HOST_CARD : CARD}>
      <Stack>
        <TextPair>
          <p>{h.text}</p>
          <NextAction>{h.nextAction}</NextAction>
        </TextPair>
        {h.kind === "location_missing" && (
          <LocateControl
            specimenName={h.specimenName}
            locations={props.locations}
            busy={props.busy}
            onLocate={(locationId, success) =>
              void props.onLocate(h.specimenId, locationId, success)
            }
            onCreateLocation={() => props.onOpen("light")}
          />
        )}
        {action && (
          <ControlRow>
            <Button type="button" variant="tinted" onClick={() => props.onOpen(action.target)}>
              {action.label}
            </Button>
          </ControlRow>
        )}
      </Stack>
    </div>
  );
}
