import type { TreatmentListRow } from "@pflanzendex/core";
import { RoundCheck, RoundCheckDone } from "@/shared/ui/round-check";
import { SwipeRow } from "@/shared/patterns/elements/swipe-row/swipe-row";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { keepTogether, overdueChip } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { ROW_ACTION } from "@/shared/lists/grouped-list/group-classes";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { ATTENTION_CLASSES } from "../../../shared/notices";
import { dateText } from "../../../shared/text";

/** The status chip of an overdue or due-today row: the status text says it first, the tint only underlines it (never by colour alone). */
const CHIP = new Set(["overdue", "today"]);

/**
 * A row that stays in its place for the undo window (SG-FEED-03, US-QS-32): its result and the undo replace the round check
 * and the swipe. The row wraps: beside the name (check and name together keep at least 13 rem) the undo sits at the trailing
 * edge; at 200 % text on a phone the undo moves below the name instead of squeezing it to a few letters (issue 2322).
 */
export interface HeldRowState {
  readonly result: string;
  /** What the undo is about, for the name of its button. */
  readonly subject: string;
  readonly busy: boolean;
  readonly onUndo: () => void;
}

/** The text of a treatment: the plant, the reason and the agent, the status chip and the due date. */
function Details(props: { row: TreatmentListRow; Name: "h4" | "h5" }) {
  const { row, Name } = props;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <Name className="text-base font-semibold">{row.specimenName}</Name>
      <p className="text-label text-muted-foreground">
        {metaParts(
          <>
            {row.reason} · {row.agent ?? "kein Mittel"}
          </>,
        )}
      </p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <p
          className={cn(
            "w-fit rounded-control px-2.5 py-0.5 text-label font-semibold",
            CHIP.has(row.status.kind) && ATTENTION_CLASSES,
          )}
        >
          {overdueChip(row.status.text) ?? keepTogether(row.status.text)}
        </p>
        <p className="text-label tabular-nums text-muted-foreground">{dateText(row.dueAt)}</p>
      </div>
    </div>
  );
}

/**
 * An open treatment (US-QS-18, issue 2434): the round check at the leading edge completes it at once, a swipe towards the
 * trailing edge is the shortcut for it (SG-TOUCH-03), and there is no button "Abhaken" any more (SG-BTN-01). The accessible
 * name of the check is the one of the former button. A press while a write runs does nothing; no selection mode here.
 */
export function Row(props: {
  row: TreatmentListRow;
  running: boolean;
  onDone: () => void;
  /** Shown as a section of another page: the specimen name is one heading level lower (US-QS-14); it stands under its section's heading (SG-LIST-10). */
  host: boolean;
  held?: HeldRowState | undefined;
}) {
  const { row, held } = props;
  const Name = props.host ? "h5" : "h4";
  const done = () => {
    if (!props.running) props.onDone();
  };
  return (
    <SwipeRow
      className="rounded-card shadow-elevation-1"
      rowClassName="flex min-w-0 flex-wrap items-center gap-2 rounded-card bg-card p-2 text-card-foreground [overflow-wrap:anywhere]"
      disabled={props.running || held !== undefined}
      onSwipe={done}
    >
      <div className="flex min-w-0 grow basis-52 items-center gap-2">
        {held ? (
          <RoundCheckDone />
        ) : (
          <RoundCheck
            busy={props.running}
            aria-label={`${row.reason} bei ${row.specimenName} als erledigt abhaken`}
            onClick={done}
          />
        )}
        <Details row={row} Name={Name} />
      </div>
      {held && (
        <div className={ROW_ACTION}>
          <UndoRow
            result={held.result}
            subject={held.subject}
            busy={held.busy}
            onUndo={held.onUndo}
          />
        </div>
      )}
    </SwipeRow>
  );
}
