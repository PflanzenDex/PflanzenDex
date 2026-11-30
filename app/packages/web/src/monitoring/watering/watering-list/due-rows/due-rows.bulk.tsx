import { Button } from "@/shared/ui/button";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { texts } from "@/shared/lib/text-rules/texts";
import type { BulkUndo, WaterEntry } from "../use-due-write";
import table from "../watering-list.de.json";

const ui = texts(table);

/**
 * The one undo of a bulk write, where the bulk button was (US-QS-32); in the selection mode the hint, and from two marks the
 * bulk button (US-QS-18). Outside the mode, and without an undo, the place is empty.
 */
export function BulkRegion(props: {
  bulk: BulkUndo | null;
  selecting: boolean;
  picked: readonly WaterEntry[];
  busy: boolean;
  water: (entries: readonly WaterEntry[]) => void;
}) {
  if (props.bulk)
    return (
      <UndoRow
        result={props.bulk.result}
        subject={props.bulk.subject}
        busy={props.busy}
        onUndo={props.bulk.onUndo}
      />
    );
  if (!props.selecting) return null;
  // One mark is no bulk entry: the hint says how to get there, the button only shows from two marks (US-QS-32).
  if (props.picked.length < 2)
    return <p className="m-0 text-sm text-muted-foreground">{ui("pickMore")}</p>;
  return (
    <Button
      size="touch"
      className="self-start"
      disabled={props.busy}
      onClick={() => props.water(props.picked)}
    >
      {ui("pickedCount", { count: props.picked.length })}
    </Button>
  );
}
