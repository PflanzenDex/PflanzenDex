import type { LeafRow as Leaf } from "@pflanzendex/core";
import type { ApiError } from "@/shared/data";
import { Button } from "@/shared/ui/button";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { texts } from "@/shared/lib/text-rules/texts";
import { dateText } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { CARD_CLASSES, RefusalAlert } from "../../shared/notices/notices";
import table from "../plant-leaves.de.json";

const t = texts(table);

const mm = (value: number | null): string => (value === null ? t("unknown") : t("size", { value }));

/**
 * A removed leaf that stays in its place for the undo window (SG-FEED-03, issue 2436): the row says "Blatt vom <Datum>
 * entfernt" and offers "Rückgängig", which records the leaf again. A refused undo shows the German text of its code in the row (P-10).
 */
export interface HeldLeaf {
  readonly busy: boolean;
  readonly error: ApiError | null;
  readonly onUndo: () => void;
}

/** The row of a removed leaf: the result and the undo replace the leaf's date, sizes and note. */
function RemovedRow(props: { date: string; held: HeldLeaf }) {
  const { date, held } = props;
  return (
    <div className={cn(CARD_CLASSES, "grid gap-2 text-sm")}>
      <UndoRow
        result={t("removed", { date })}
        subject={t("undoSubject", { date })}
        busy={held.busy}
        onUndo={held.onUndo}
      />
      {held.error ? <RefusalAlert error={held.error} /> : null}
    </div>
  );
}

/**
 * One leaf of the list (US-WAC-07): its date and sizes, with "Blatt entfernen" on the same line, and the note below.
 * "Blatt entfernen" removes the leaf at once, with no question (SG-SHEET-06); the row then turns in place into the undo row
 * (`held`, SG-FEED-03). At 360 px the sizes line fits beside the label only with the tighter `px-2` and `gap-1` (issue 1853); a
 * wrapped sizes line overflowed the one-screen gate.
 */
export function LeafRow(props: {
  row: Leaf;
  busy: boolean;
  onRemove: (row: Leaf) => void;
  held?: HeldLeaf | undefined;
}) {
  const { row } = props;
  const date = dateText(row.date);
  if (props.held) return <RemovedRow date={date} held={props.held} />;
  return (
    <div className={cn(CARD_CLASSES, "grid gap-2 text-sm")}>
      <div className="flex items-center justify-between gap-1">
        <div className="grid min-w-0 gap-0.5">
          <p className="font-semibold">{date}</p>
          {/* The length and the width break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
          <p>
            {metaParts(
              `${t("sizes.length", { length: mm(row.lengthMm) })} · ${t("sizes.width", { width: mm(row.widthMm) })}`,
            )}
          </p>
        </div>
        <Button
          type="button"
          variant="destructive-plain"
          size="sm"
          className="w-auto shrink-0 px-2"
          disabled={props.busy}
          aria-label={t("removeLabel", { date })}
          onClick={() => props.onRemove(row)}
        >
          {t("remove")}
        </Button>
      </div>
      {row.note ? <p className="text-muted-foreground">{row.note}</p> : null}
    </div>
  );
}
