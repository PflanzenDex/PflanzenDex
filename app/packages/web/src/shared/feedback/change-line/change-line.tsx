import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/shared/lib/utils";
import { UndoButton, UndoWord } from "../undo-row/undo-row";
import type { ChangeResult } from "./use-change-undo";

const FOCUSABLE = "button, select, input, textarea, [href], [tabindex]:not([tabindex='-1'])";

/** The control whose value the undo is about gets the focus: the choice of `value`, else the pressed one, else the first. */
function focusControl(area: HTMLElement | null, value?: string) {
  if (!area) return;
  const choices = Array.from(area.querySelectorAll<HTMLElement>("[data-value]"));
  const target =
    choices.find((choice) => choice.dataset.value === value) ??
    area.querySelector<HTMLElement>('[aria-pressed="true"]') ??
    area.querySelector<HTMLElement>(FOCUSABLE);
  target?.focus();
}

/**
 * The undo of a held change. When it goes away while it holds the focus, the focus goes to the control, not to the sheet or
 * the body (US-QS-15, WCAG 2.4.3, issue 3130): on a press to the choice from before, at the end of the window to the control.
 * A focus another element holds stays where it is.
 */
function ChangeUndo(props: {
  result: ChangeResult;
  subject: string;
  busy: boolean;
  control: RefObject<HTMLDivElement | null>;
}) {
  const { result, control } = props;
  const button = useRef<HTMLButtonElement>(null);
  // The cleanup of a layout effect runs while the button is still in the page and holds the focus, before it is removed.
  useLayoutEffect(() => {
    const node = button.current;
    const area = control.current;
    return () => {
      if (node !== null && document.activeElement === node) focusControl(area);
    };
  }, [control]);
  return (
    <UndoButton
      ref={button}
      subject={props.subject}
      busy={props.busy}
      onUndo={() => {
        if (document.activeElement === button.current) focusControl(control.current, result.before);
        result.onUndo();
      }}
      // Down to the control's top edge (the 4 px gap of the grid), up from there: 44 px (SG-TOUCH-01).
      className="group/undo absolute -bottom-1 right-0 h-11 items-end px-0 pb-1 hover:bg-transparent"
    >
      <span className="rounded-control px-2 group-hover/undo:bg-accent">
        <UndoWord />
      </span>
    </UndoButton>
  );
}

/**
 * One value with its label row and control, and for the undo window after a saved change "Rückgängig" at the end of the label
 * row (SG-FEED-01, SG-FEED-03, US-QS-32, issue 3119). The undo takes no room of its own: at rest nothing is reserved below
 * the control (SG-SHAPE-09). The label row keeps the width of the button free all the time, so nothing rewraps or moves when
 * the button comes or goes (SG-FEED-05). The button stands after the control in the DOM, so it is the next stop of the
 * keyboard after the control, and it never takes the focus from it (issue 2536); when it goes away while it has the focus, the
 * control gets it (issue 3130). Its hit area is 44 px high and hangs upward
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
  const control = useRef<HTMLDivElement>(null);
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
      <div ref={control} className="col-span-2 col-start-1 row-start-2 min-w-0">
        {props.children}
      </div>
      <div className="relative col-start-2 row-start-1">
        {/* The width of the button, without height: the label wraps before it, also at rest. */}
        <span
          aria-hidden="true"
          className="invisible block h-0 overflow-hidden whitespace-nowrap px-2 text-sm font-semibold"
        >
          <UndoWord />
        </span>
        {result && (
          <ChangeUndo result={result} subject={props.subject} busy={props.busy} control={control} />
        )}
      </div>
    </div>
  );
}
