import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { UndoButton, UndoWord } from "../undo-row/undo-row";
import type { ChangeResult } from "./use-change-undo";

/**
 * One value with its label row and control, and for the undo window after a saved change "Rückgängig" at the end of the label
 * row (SG-FEED-01, SG-FEED-03, US-QS-32, issue 3119). The undo takes no room of its own: at rest nothing is reserved below
 * the control (SG-SHAPE-09). The label row keeps the width of the button free all the time, so nothing rewraps or moves when
 * the button comes or goes (SG-FEED-05). The button stands after the control in the DOM, so it is the next stop of the
 * keyboard after the control, and it never takes the focus from it (issue 2536). Its hit area is 44 px high and hangs upward
 * from the label row, so it covers no part of the control (SG-TOUCH-01). The control shows the new value and the live region
 * says the sentence; the label row is highlighted briefly and `n` replays the highlight of a repeated result (SG-MOTION-07).
 */
export function ChangeLine(props: {
  result: ChangeResult | null;
  /** What the undo is about, for the name of the button. */
  subject: string;
  busy: boolean;
  /** The label row: the label of the field, or the name of the item. */
  label: ReactNode;
  /** The control that changes the value. */
  children: ReactNode;
  className?: string | undefined;
}) {
  const { result } = props;
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1", props.className)}>
      {result && (
        <span
          key={result.n}
          aria-hidden="true"
          className="col-span-2 col-start-1 row-start-1 animate-changed rounded-control"
        />
      )}
      <div className="col-start-1 row-start-1 min-w-0">{props.label}</div>
      <div className="col-span-2 col-start-1 row-start-2 min-w-0">{props.children}</div>
      <div className="relative col-start-2 row-start-1">
        {/* The width of the button, without height: the label wraps before it, also at rest. */}
        <span
          aria-hidden="true"
          className="invisible block h-0 overflow-hidden whitespace-nowrap px-2 text-sm font-semibold"
        >
          <UndoWord />
        </span>
        {result && (
          <UndoButton
            subject={props.subject}
            onUndo={result.onUndo}
            busy={props.busy}
            // Down to the control's top edge (the 4 px gap of the grid), up from there: 44 px (SG-TOUCH-01).
            className="group/undo absolute -bottom-1 right-0 h-11 items-end px-0 pb-1 hover:bg-transparent"
          >
            <span className="rounded-control px-2 group-hover/undo:bg-accent">
              <UndoWord />
            </span>
          </UndoButton>
        )}
      </div>
    </div>
  );
}
