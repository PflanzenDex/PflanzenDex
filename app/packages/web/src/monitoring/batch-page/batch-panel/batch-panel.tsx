// The choice and the button of "Mehrere eintragen" (US-BES-20): the event, the preselection, the plants as check rows. The
// button stands above the list (SG-LIST-02) and says why it is off (P-09, SG-BTN-05).
import { useState } from "react";
import { MAX_WATERED, type SpecimenCard } from "@pflanzendex/core";
import { PlantRows } from "@/collection";
import { CheckRow } from "@/shared/lists/check-row/check-row";
import { GROUP } from "@/shared/lists/grouped-list/group-classes";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { plantNameText } from "@/shared/species-name/species-name";
import { Button } from "@/shared/ui/button";
import type { BatchEvent } from "../../api/batch-api";
import { useDueIds } from "../../api/due-count/due-count";
import table from "../batch-page.de.json";
import { useBatchChoice } from "../use-batch-choice";
import { useBatchWrite } from "../use-batch-write";
import { BatchOutcome } from "../batch-outcome/batch-outcome";
import { PreselectionField } from "../preselection-field/preselection-field";

const ui = texts(table);
const plural = plurals(table);

/** Why nothing can be sent, or `null` when it can. */
function blockedBy(count: number): string | null {
  if (count === 0) return ui("noPlant");
  return count > MAX_WATERED ? ui("tooMany", { max: MAX_WATERED }) : null;
}

function SaveAction(props: { count: number; busy: boolean; onSave: () => void }) {
  const blocked = blockedBy(props.count);
  return (
    <Stack dense>
      <Button
        type="button"
        size="lg"
        needsNetwork
        disabled={blocked !== null}
        aria-disabled={props.busy || undefined}
        aria-describedby="batch-save-hint"
        onClick={() => {
          if (!props.busy) props.onSave();
        }}
      >
        {props.count > 0 ? plural.counted("saveCount", props.count) : ui("save")}
      </Button>
      <p id="batch-save-hint" className="text-sm text-muted-foreground">
        {blocked ?? ui("ready")}
      </p>
    </Stack>
  );
}

export function BatchPanel(props: {
  api: string;
  token: () => Promise<string | undefined>;
  cards: readonly SpecimenCard[];
}) {
  const { api, token, cards } = props;
  const [event, setEvent] = useState<BatchEvent>("water");
  const due = useDueIds(api, token);
  const choice = useBatchChoice(cards, due.ids);
  const write = useBatchWrite(api, token, choice.keep);
  const rows = useRowPageSize();
  const save = () =>
    write.save({
      event,
      plants: choice.chosen.map((c) => ({
        id: c.id,
        name: plantNameText(c.name, c.speciesLatinName),
      })),
    });
  return (
    <Stack>
      <p className="text-sm">{ui("intro")}</p>
      <SegmentedControl
        label={ui("event")}
        options={[
          { value: "water", label: ui("event.water") },
          { value: "fertilize", label: ui("event.fertilize") },
        ]}
        value={event}
        onChange={setEvent}
        disabled={write.running}
      />
      <PreselectionField
        cards={cards}
        value={choice.preselection}
        onChange={choice.preselect}
        due={due}
        disabled={write.running}
      />
      <SaveAction count={choice.chosen.length} busy={write.running} onSave={save} />
      <BatchOutcome write={write} />
      <ul className={GROUP}>
        <CheckRow
          plain
          title={ui("all")}
          checked={cards.length > 0 && choice.chosen.length === cards.length}
          disabled={write.running}
          onChange={(e) => choice.chooseAll(e.target.checked)}
        />
      </ul>
      <PlantRows
        cards={cards}
        pageSize={rows}
        isChosen={(card) => choice.chosenIds.has(card.id)}
        onToggle={choice.toggle}
        disabled={write.running}
      />
    </Stack>
  );
}
