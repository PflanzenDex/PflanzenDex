import type {
  LeafComparison,
  LeafDirection,
  LeafMeasure,
  LeafRow as Leaf,
} from "@pflanzendex/core";
import type { ApiError } from "@/shared/data";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Button } from "@/shared/ui/button.with-write";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { texts } from "@/shared/lib/text-rules/texts";
import { dateText, withUnit } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { CARD_CLASSES, RefusalAlert } from "../../shared/notices/notices";
import table from "../plant-leaves.de.json";

const t = texts(table);

/** The sentence of a comparison, by measure and direction; the keys live in the message table (US-WAC-07). */
const COMPARISON: Record<LeafMeasure, Record<LeafDirection, keyof typeof table>> = {
  length: {
    larger: "comparison.length.larger",
    smaller: "comparison.length.smaller",
    same: "comparison.length.same",
  },
  width: {
    larger: "comparison.width.larger",
    smaller: "comparison.width.smaller",
    same: "comparison.width.same",
  },
};

/**
 * The comparison of the newest leaf as one full sentence with the difference and its unit and the date of the leaf it is
 * compared with: "10 mm länger als das Blatt vom 27.10.2026." (issue 1973, F-0203, SG-COPY-01, SG-FMT-02). It is the meta line of
 * that leaf's row, where both leaves are named, not a fragment above the list.
 */
export const comparisonText = (comparison: LeafComparison): string =>
  t(COMPARISON[comparison.measure][comparison.direction], {
    difference: withUnit(comparison.differenceMm, "mm"),
    date: dateText(comparison.againstDate),
  });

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
    <div className={cn(CARD_CLASSES, "text-sm")}>
      <Stack dense>
        <UndoRow
          result={t("removed", { date })}
          subject={t("undoSubject", { date })}
          busy={held.busy}
          needsNetwork
          onUndo={held.onUndo}
        />
        {held.error ? <RefusalAlert error={held.error} /> : null}
      </Stack>
    </div>
  );
}

/**
 * One leaf of the list (US-WAC-07): its date and sizes, with "Blatt entfernen" on the same line, and the note below.
 * "Blatt entfernen" removes the leaf at once, with no question (SG-SHEET-06); the row then turns in place into the undo row
 * (`held`, SG-FEED-03). At 360 px the sizes line has little room beside "Blatt entfernen", so the button keeps the tighter
 * `px-2` (issue 1853).
 */
export function LeafRow(props: {
  row: Leaf;
  busy: boolean;
  /** No "Blatt entfernen": the keeper switch is off and the row only shows the recorded leaf (US-ONB-09). */
  readOnly?: boolean;
  onRemove: (row: Leaf) => void;
  held?: HeldLeaf | undefined;
  /** Set on the newest leaf only: what it was compared with (US-WAC-07, P-08); left out where no pair of sizes exists. */
  comparison?: LeafComparison | null | undefined;
}) {
  const { row } = props;
  const date = dateText(row.date);
  if (props.held) return <RemovedRow date={date} held={props.held} />;
  return (
    <div className={cn(CARD_CLASSES, "text-sm")}>
      <Stack dense>
        <ControlRow nowrap justify="split">
          <TextPair>
            <p className="font-semibold">{date}</p>
            {/* The length and the width break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
            <p>
              {metaParts(
                `${t("sizes.length", { length: mm(row.lengthMm) })} · ${t("sizes.width", { width: mm(row.widthMm) })}`,
              )}
            </p>
          </TextPair>
          {props.readOnly ? null : (
            <Button
              type="button"
              variant="destructive-plain"
              size="sm"
              className="w-auto shrink-0 px-2"
              writing={props.busy}
              needsNetwork
              aria-label={t("removeLabel", { date })}
              onClick={() => props.onRemove(row)}
            >
              {t("remove")}
            </Button>
          )}
        </ControlRow>
        {props.comparison ? (
          <p className="text-muted-foreground">{comparisonText(props.comparison)}</p>
        ) : null}
        {row.note ? <p className="text-muted-foreground">{row.note}</p> : null}
      </Stack>
    </div>
  );
}
