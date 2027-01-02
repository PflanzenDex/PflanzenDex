import type { TreatmentListRow } from "@pflanzendex/core";
import { Link } from "react-router";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { RoundCheck, RoundCheckDone } from "@/shared/ui/round-check";
import { SwipeRow } from "@/shared/patterns/elements/swipe-row/swipe-row";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { keepTogether, overdueChip } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { INTERACTIVE, ROW_ACTION } from "@/shared/lists/grouped-list/row-classes";
import { RowChevron } from "@/shared/lists/grouped-list/row-parts/row-parts";
import { treatmentAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { ATTENTION_CLASSES } from "../../../shared/notices";
import { texts } from "@/shared/lib/text-rules/texts";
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
  /** The date was deleted, not ticked off: no check mark stands in the place of the round check. */
  readonly removed?: boolean | undefined;
}

/** The text of a treatment: the plant, the reason and the agent, the status chip (it says the due state once, #2151). */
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
        <p
          className={cn(
            "w-fit rounded-control px-2.5 py-0.5 text-label font-semibold",
            CHIP.has(row.status.kind) && ATTENTION_CLASSES,
          )}
        >
          {overdueChip(row.status.text) ?? keepTogether(row.status.text)}
        </p>
      </TextPair>
    </div>
  );
}

/** The round check of an open row, or what stands in its place while the row waits out its undo. */
function Leading(props: {
  row: TreatmentListRow;
  running: boolean;
  held: HeldRowState | undefined;
  onDone: () => void;
}) {
  // A deleted date was not done: its place stays empty, so the text does not move (US-BEH-01).
  if (props.held?.removed) return <span aria-hidden="true" className="size-11 shrink-0" />;
  if (props.held) return <RoundCheckDone />;
  const { reason, specimenName: name } = props.row;
  return (
    <RoundCheck
      busy={props.running}
      aria-label={ui("checkLabel", { reason, name })}
      onClick={props.onDone}
    />
  );
}

/**
 * The text of an open treatment leads to its page (US-BEH-01, SG-NAV-04, DS-58), with the chevron of every row that opens a
 * view (SG-TOUCH-02). A row in its undo window is no way to a page: its treatment is done or being deleted.
 */
function Opens(props: { row: TreatmentListRow; held: boolean }) {
  // The name stands under the heading of its section (SG-LIST-10): h1 the page, h2 the list, h3 the section.
  const details = <Details row={props.row} Name="h4" />;
  if (props.held) return details;
  return (
    <Link
      to={treatmentAddress(props.row.id)}
      state={pushedState()}
      className={cn("block min-w-0 flex-1 rounded-control", INTERACTIVE)}
    >
      <ControlRow nowrap>
        {details}
        <RowChevron />
      </ControlRow>
    </Link>
  );
}

/**
 * An open treatment (US-QS-18, issue 2434): the round check at the leading edge completes it at once, a swipe towards the
 * trailing edge is the shortcut for it (SG-TOUCH-03), and there is no button "Abhaken" any more (SG-BTN-01). The accessible
 * name of the check is the one of the former button. A press while a write runs does nothing; no selection mode here. A tap
 * on the text opens the page of the treatment (US-BEH-01); the click that follows a swipe is swallowed by the row.
 */
export function Row(props: {
  row: TreatmentListRow;
  running: boolean;
  onDone: () => void;
  held?: HeldRowState | undefined;
}) {
  const { row, held } = props;
  const done = () => {
    if (!props.running) props.onDone();
  };
  return (
    <SwipeRow
      rowClassName="min-w-0 py-2 pl-2 pr-4 [overflow-wrap:anywhere]"
      disabled={props.running || held !== undefined}
      onSwipe={done}
    >
      <ControlRow>
        <div className="min-w-0 grow basis-52">
          <ControlRow nowrap>
            <Leading row={row} running={props.running} held={held} onDone={done} />
            <Opens row={row} held={held !== undefined} />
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
