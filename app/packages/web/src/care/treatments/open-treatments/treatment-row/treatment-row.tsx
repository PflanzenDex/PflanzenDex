import type { TreatmentListRow } from "@pflanzendex/core";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { RoundCheck, RoundCheckDone } from "@/shared/ui/round-check";
import { SwipeRow } from "@/shared/patterns/elements/swipe-row/swipe-row";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { keepTogether, overdueChip } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { ROW_ACTION } from "@/shared/lists/grouped-list/group-classes";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { ATTENTION_CLASSES } from "../../../shared/notices";
import { texts } from "@/shared/lib/text-rules/texts";
import { dateText } from "../../../shared/text";
import table from "../open-treatments.de.json";

const ui = texts(table);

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
function Details(props: { row: TreatmentListRow; Name: "h4" }) {
  const { row, Name } = props;
  return (
    <div className="min-w-0 flex-1">
      <TextPair>
        <Name className="text-base font-semibold">{row.specimenName}</Name>
        <p className="text-sm text-muted-foreground">
          {metaParts(
            <>
              {row.reason} · {row.agent ?? ui("noAgent")}
            </>,
          )}
        </p>
        <MetaLine>
          <p
            className={cn(
              "w-fit rounded-control px-2.5 py-0.5 text-label font-semibold",
              CHIP.has(row.status.kind) && ATTENTION_CLASSES,
            )}
          >
            {overdueChip(row.status.text) ?? keepTogether(row.status.text)}
          </p>
          <p className="text-sm tabular-nums text-muted-foreground">{dateText(row.dueAt)}</p>
        </MetaLine>
      </TextPair>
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
  held?: HeldRowState | undefined;
}) {
  const { row, held } = props;
  // The name stands under the heading of its section (SG-LIST-10): h1 the page, h2 the list, h3 the section.
  const Name = "h4";
  const done = () => {
    if (!props.running) props.onDone();
  };
  return (
    <SwipeRow
      className="rounded-card shadow-elevation-1"
      rowClassName="min-w-0 rounded-card bg-card p-2 text-card-foreground [overflow-wrap:anywhere]"
      disabled={props.running || held !== undefined}
      onSwipe={done}
    >
      <ControlRow>
        <div className="min-w-0 grow basis-52">
          <ControlRow nowrap>
            {held ? (
              <RoundCheckDone />
            ) : (
              <RoundCheck
                busy={props.running}
                aria-label={ui("checkLabel", { reason: row.reason, name: row.specimenName })}
                onClick={done}
              />
            )}
            <Details row={row} Name={Name} />
          </ControlRow>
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
      </ControlRow>
    </SwipeRow>
  );
}
