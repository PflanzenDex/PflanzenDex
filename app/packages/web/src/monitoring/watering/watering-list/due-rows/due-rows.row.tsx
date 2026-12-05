import { Checkbox } from "@/shared/ui/checkbox";
import { RoundCheck, RoundCheckDone } from "@/shared/ui/round-check";
import { SwipeRow } from "@/shared/patterns/elements/swipe-row/swipe-row";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import type { Held } from "@/shared/feedback/undo-row/use-undo";
import { keepTogether } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { ROW_ACTION } from "@/shared/lists/grouped-list/group-classes";
import { texts } from "@/shared/lib/text-rules/texts";
import type { WateringDueRow } from "../../../api/reminders-api";
import table from "../watering-list.de.json";

const ui = texts(table);

/** The look of a row; the name breaks at a syllable, and a word wider than the row breaks anywhere (issue 1903). */
const ROW = "rounded-lg border border-border p-3 [overflow-wrap:anywhere]";

const sinceText = (d: WateringDueRow) =>
  d.lastWateredOn === null
    ? ui("since.never")
    : keepTogether(ui("since.days", { days: d.daysSince }));

/** The name and the last watering with the interval of a plant. */
function PlantText(props: { row: WateringDueRow; className?: string }) {
  const r = props.row;
  return (
    <span className={cn("min-w-0", props.className)}>
      <span className="break-words font-semibold hyphens-auto">{r.name}</span>
      <span className="block text-sm tabular-nums text-muted-foreground">
        {sinceText(r)},{" "}
        {ui("interval", { days: keepTogether(ui("days", { count: r.intervalDays })) })}
      </span>
    </span>
  );
}

/**
 * A due plant (US-QS-18, issue 2434): the round check at the leading edge writes this one plant at once; a swipe on the row
 * towards its trailing edge is the shortcut for it, and a long press the shortcut for the selection mode. A tap on the row
 * outside the check writes nothing. The text takes the rest of the row and the row never wraps: no action sits at its end.
 */
export function DueRow(props: {
  row: WateringDueRow;
  busy: boolean;
  onWater: () => void;
  onLongPress: () => void;
}) {
  const { row, busy } = props;
  return (
    <SwipeRow
      className="rounded-lg"
      rowClassName={cn("flex items-center gap-2", ROW)}
      disabled={busy}
      onSwipe={props.onWater}
      onLongPress={props.onLongPress}
    >
      <RoundCheck
        aria-label={ui("waterOne", { name: row.name })}
        busy={busy}
        onClick={props.onWater}
      />
      <PlantText row={row} className="flex-1" />
    </SwipeRow>
  );
}

/**
 * A due plant in the selection mode (US-QS-18): the leading control is the square checkbox, the whole row marks and unmarks
 * (SG-TOUCH-02); the round check and the swipe are off, so the two controls never stand side by side.
 */
export function PickRow(props: { row: WateringDueRow; checked: boolean; onToggle: () => void }) {
  return (
    <Checkbox checked={props.checked} onChange={props.onToggle} rowClassName={cn("min-w-0", ROW)}>
      <PlantText row={props.row} />
    </Checkbox>
  );
}

/**
 * A plant that stays in its place for the undo window (SG-FEED-03, US-QS-32): its result, and the undo where the write was
 * one plant. A plant of a bulk write shows its result only; the undo sits below the list. The done mark keeps the place of
 * the round check, so the name does not move.
 */
export function HeldRow(props: {
  row: WateringDueRow;
  held: Held<WateringDueRow>;
  busy: boolean;
  onUndo: (() => void) | undefined;
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-2", ROW)}>
      <div className="flex min-w-0 items-center gap-2">
        <RoundCheckDone />
        <span className="min-w-0 flex-1 font-semibold">{props.row.name}</span>
      </div>
      <div className={ROW_ACTION}>
        <UndoRow
          result={props.held.result}
          subject={props.row.name}
          busy={props.busy}
          onUndo={props.onUndo}
        />
      </div>
    </div>
  );
}
