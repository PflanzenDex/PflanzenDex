// The choice and the button of "Mehrere eintragen" (US-BES-20): the event, the preselection, the plants as check rows. The
// button stands above the list (SG-LIST-02) and says why it is off (P-09, SG-BTN-05). Below the button one line of a fixed
// height holds the hint, then the result with its undo, so ticking and saving move no row (SG-FEED-05).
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
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import type { BatchEvent } from "../../api/batch-api";
import { useDueIds } from "../../api/due-count/due-count";
import table from "../batch-page.de.json";
import { useBatchChoice } from "../use-batch-choice";
import { useBatchWrite, type BatchWrite } from "../use-batch-write";
import { BatchError, BatchNote, BatchRefused } from "../batch-outcome/batch-outcome";
import { PreselectionField } from "../preselection-field/preselection-field";

const ui = texts(table);
const plural = plurals(table);

/** Why nothing can be sent, or `null` when it can. */
function blockedBy(count: number): { text: string; limit: boolean } | null {
  if (count === 0) return { text: ui("noPlant"), limit: false };
  return count > MAX_WATERED ? { text: ui("tooMany", { max: MAX_WATERED }), limit: true } : null;
}

function SaveAction(props: { count: number; write: BatchWrite; onSave: () => void }) {
  const blocked = blockedBy(props.count);
  const busy = props.write.running;
  return (
    <Stack dense>
      <NetworkSlot>
        <Button
          type="button"
          needsNetwork
          disabled={blocked !== null}
          aria-disabled={busy || undefined}
          aria-describedby="batch-save-hint"
          onClick={() => {
            if (!busy) props.onSave();
          }}
        >
          {props.count > 0 ? plural.counted("saveCount", props.count) : ui("save")}
        </Button>
        <BatchNote write={props.write} blocked={blocked} />
      </NetworkSlot>
    </Stack>
  );
}

/**
 * The button with its line and "Alle auswählen". No gap between the two: the room of the line below the button is their
 * distance (SG-SHAPE-09).
 */
function ChoiceHead(props: {
  count: number;
  total: number;
  write: BatchWrite;
  onSave: () => void;
  onChooseAll: (on: boolean) => void;
}) {
  return (
    <div>
      <SaveAction count={props.count} write={props.write} onSave={props.onSave} />
      <Stack dense>
        <BatchError write={props.write} />
        <ul className={GROUP}>
          <CheckRow
            plain
            title={ui("all")}
            checked={props.total > 0 && props.count === props.total}
            disabled={props.write.running}
            onChange={(e) => props.onChooseAll(e.target.checked)}
          />
        </ul>
      </Stack>
    </div>
  );
}

const sentPlants = (cards: readonly SpecimenCard[]) =>
  cards.map((c) => ({ id: c.id, name: plantNameText(c.name, c.speciesLatinName) }));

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
  return (
    <Stack>
      <p className="text-sm text-muted-foreground">{ui("intro")}</p>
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
      <ChoiceHead
        count={choice.chosen.length}
        total={cards.length}
        write={write}
        onSave={() => write.save({ event, plants: sentPlants(choice.chosen) })}
        onChooseAll={choice.chooseAll}
      />
      <PlantRows
        cards={cards}
        pageSize={rows}
        isChosen={(card) => choice.chosenIds.has(card.id)}
        onToggle={choice.toggle}
        disabled={write.running}
      />
      <BatchRefused write={write} />
    </Stack>
  );
}
