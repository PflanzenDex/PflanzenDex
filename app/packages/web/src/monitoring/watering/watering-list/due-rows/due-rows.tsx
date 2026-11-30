import { useRef } from "react";
import { Button } from "@/shared/ui/button";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Held } from "@/shared/feedback/undo-row/use-undo";
import type { WateringDueRow } from "../../../api/reminders-api";
import type { BulkUndo, WaterEntry } from "../use-due-write";
import table from "../watering-list.de.json";
import { BulkRegion } from "./due-rows.bulk";
import { DueRow, HeldRow, PickRow } from "./due-rows.row";
import { useSelection } from "./due-rows.selection";

const ui = texts(table);

/** Rows per page (starting value, assumption; US-QS-18). */
const PAGE_SIZE = 3;

/** One row of the list: a held plant shows its result, otherwise a due plant its round check, or in the selection mode its box. */
function ItemRow(props: {
  row: WateringDueRow;
  index: number;
  held: Held<WateringDueRow> | undefined;
  selecting: boolean;
  checked: boolean;
  busy: boolean;
  toggle: () => void;
  longPress: () => void;
  water: (entries: readonly WaterEntry[]) => void;
  undoPlant: (group: string) => void;
}) {
  const { row, held } = props;
  if (held)
    return (
      <HeldRow
        row={row}
        held={held}
        busy={props.busy}
        onUndo={held.undoable ? () => props.undoPlant(held.group) : undefined}
      />
    );
  if (props.selecting) return <PickRow row={row} checked={props.checked} onToggle={props.toggle} />;
  return (
    <DueRow
      row={row}
      busy={props.busy}
      onWater={() => props.water([{ row, index: props.index }])}
      onLongPress={props.longPress}
    />
  );
}

/**
 * The due rows (US-QS-18, issue 2434): each with its round check and swipe; "Mehrere auswählen" above the list, from two due
 * plants, and a long press on a row enter the selection mode, where the rows have boxes, a hint and from two marks one bulk
 * write. A changed row stays in its place for the undo window (`held`); its write belongs to `DueList`, which stays mounted
 * while the list is empty (F-0075, US-QS-32).
 */
export function Rows(props: {
  rows: readonly WateringDueRow[];
  held: ReadonlyMap<string, Held<WateringDueRow>>;
  busy: boolean;
  water: (entries: readonly WaterEntry[]) => void;
  undoPlant: (group: string) => void;
  bulk: BulkUndo | null;
}) {
  const toggle = useRef<HTMLButtonElement>(null);
  const pick = useSelection(props.rows, props.held, toggle);
  const water = (entries: readonly WaterEntry[]) => {
    pick.finish();
    props.water(entries);
  };
  const due = props.rows.filter((r) => !props.held.has(r.specimenId)).length;
  return (
    <div className="flex flex-col gap-3">
      {(due >= 2 || pick.selecting) && (
        <Button
          ref={toggle}
          type="button"
          variant="plain"
          size="sm"
          className="self-end"
          onClick={pick.selecting ? pick.leave : pick.enter}
        >
          {ui(pick.selecting ? "selectDone" : "select")}
        </Button>
      )}
      <ScrollEntries
        items={props.rows}
        pageSize={PAGE_SIZE}
        label={ui("pager")}
        getKey={(r) => r.specimenId}
        renderItem={(r) => (
          <ItemRow
            row={r}
            index={props.rows.indexOf(r)}
            held={props.held.get(r.specimenId)}
            selecting={pick.selecting}
            checked={pick.isMarked(r.specimenId)}
            busy={props.busy}
            toggle={() => pick.mark(r.specimenId)}
            longPress={() => pick.enterWith(r.specimenId)}
            water={water}
            undoPlant={props.undoPlant}
          />
        )}
      />
      <BulkRegion
        bulk={props.bulk}
        selecting={pick.selecting}
        picked={pick.picked}
        busy={props.busy}
        water={water}
      />
    </div>
  );
}
