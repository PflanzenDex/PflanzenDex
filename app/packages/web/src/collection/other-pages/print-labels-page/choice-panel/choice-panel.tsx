// The choice on the label page (US-BES-17): the format, one sample label, the plants in pages as check rows and the
// print button with the next step.
import { useState } from "react";
import type { SpecimenCard } from "@pflanzendex/core";
import { CheckRow } from "@/shared/lists/check-row/check-row";
import { ROW_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import type { EntriesPaging } from "@/shared/patterns/responsive/entry-list/paging/paging";
import { Button } from "@/shared/ui/button";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { plantNameText } from "@/shared/species-name/species-name";
import type { CardPages } from "../../../specimens/cards/use-card-pages";
import { ChooseAll } from "../choose-all/choose-all";
import { SampleLabel, type LabelFormat, type LabelPlant } from "../label-sheet/label-sheet";
import type { LabelCultivars } from "../use-label-cultivars";
import table from "../print-labels-page.de.json";

type Token = () => Promise<string | undefined>;
const ui = texts(table);
const plural = plurals(table);

/** The server paging of the plant list for the list (FR-BES-23): the total, the loading state and a failure's text. */
function pagingOf(list: CardPages): EntriesPaging {
  return {
    total: list.total ?? 0,
    loading: list.status === "pending" || list.loadingMore,
    ...(list.error === undefined ? {} : { failure: list.error.text || ui("failed") }),
    onMore: list.loadMore,
    onRetry: list.retry,
    loadingText: ui("loadingMore"),
    retryText: ui("retry"),
  };
}

/** What the next step is (P-09): the missing plant, or the print once everything is ready (the format is always chosen). */
function nextStep(chosen: number, preparing: boolean): string {
  if (chosen === 0) return ui("noPlant");
  if (preparing) return ui("preparing");
  return ui("ready");
}

/** The label format as a segmented control with a preselected choice (US-QS-32). */
function FormatChoice(props: { format: LabelFormat; onFormat: (format: LabelFormat) => void }) {
  return (
    <Stack dense>
      <p className="font-semibold">{ui("format")}</p>
      <SegmentedControl
        label={ui("format")}
        options={[
          { value: "sheet", label: ui("formatSheet") },
          { value: "single", label: ui("formatSingle") },
        ]}
        value={props.format}
        onChange={props.onFormat}
      />
    </Stack>
  );
}

/** The choice: the format, the plants in pages as check rows (SG-CTRL-02), and the print button with the next step (P-09). */
export function ChoicePanel(props: {
  api: string;
  token: Token;
  list: CardPages;
  rows: number;
  chosen: readonly SpecimenCard[];
  onToggle: (card: SpecimenCard) => void;
  onChoose: (cards: readonly SpecimenCard[]) => void;
  /** The plant of the sample label. */
  sample: LabelPlant | undefined;
  format: LabelFormat;
  onFormat: (format: LabelFormat) => void;
  cultivars: LabelCultivars;
}) {
  const { list, rows, chosen, onToggle, format, onFormat, cultivars } = props;
  const ready = chosen.length > 0 && cultivars.status === "ready";
  // While "Alle auswählen" reads the other plants, no row takes a tick: the answer replaces the choice.
  const [reading, setReading] = useState(false);
  return (
    // min-h-0: the list takes the free height and scrolls in its box, the print button stays below it; at a larger text size
    // the list keeps its minimum and the frame scrolls (issue 1113).
    <Stack fill>
      <p className="text-sm text-muted-foreground">{ui("intro")}</p>
      <FormatChoice format={format} onFormat={onFormat} />
      {props.sample ? (
        <SampleLabel plant={props.sample} format={format} label={ui("sample")} />
      ) : null}
      <ChooseAll
        api={props.api}
        token={props.token}
        list={list}
        chosen={chosen}
        onChoose={props.onChoose}
        reading={reading}
        onReading={setReading}
      />
      <ScrollEntries
        items={list.cards}
        pageSize={rows}
        label={ui("list")}
        getKey={(card) => card.id}
        paging={pagingOf(list)}
        listClassName={ROW_GROUP}
        renderItem={(card) => (
          <CheckRow
            bare
            plain
            title={plantNameText(card.name, card.speciesLatinName)}
            meta={card.location ?? ui("unknownLocation")}
            checked={chosen.some((c) => c.id === card.id)}
            disabled={reading}
            onChange={() => onToggle(card)}
          />
        )}
      />
      <PrintAction
        ready={ready}
        count={chosen.length}
        unreadable={cultivars.unreadable}
        hint={nextStep(chosen.length, cultivars.status === "pending")}
      />
    </Stack>
  );
}

/** Printing opens the print dialog once everything is chosen; its label counts the labels (US-QS-32); the hint says what is missing (P-09, P-10). */
function PrintAction(props: { ready: boolean; unreadable: boolean; count: number; hint: string }) {
  return (
    <Stack dense>
      {props.unreadable ? (
        <p role="status" className="text-sm">
          {ui("unreadable")}
        </p>
      ) : null}
      <Button
        type="button"
        disabled={!props.ready}
        aria-describedby="print-labels-hint"
        onClick={() => window.print()}
      >
        {props.count === 0 ? ui("print") : plural.counted("printCount", props.count)}
      </Button>
      <p id="print-labels-hint" className="text-sm text-muted-foreground">
        {props.hint}
      </p>
    </Stack>
  );
}
