import * as React from "react";
import { Check } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Spinner } from "./button.spinner";
import { useKeptFocus, useTappedWrite } from "./button.writing";

/** The name is required by type: the circle has no text (DS-17). It says what the check writes and for which object. */
export type RoundCheckProps = Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label" | "children" | "type"
> & {
  "aria-label": string;
  /**
   * A write that a check of this kind starts is running (US-QS-32): the check that was pressed turns its circle into the
   * spinner, stays focusable and says it is busy (`aria-disabled`, SC 2.4.3); the others look as before. None writes again.
   */
  writing?: boolean;
  /** This check's own write is running: the pending look, whoever started it (the catalog of states shows it). */
  pending?: boolean;
};

/**
 * The round check at the leading edge of a task row (issue 2434, US-QS-18; Google Tasks, Apple Reminders, Todoist): one
 * press completes that one task at once, so it is a button and no checkbox that waits for a save (SG-CTRL-02). The hit
 * area is 44 × 44 px (SG-TOUCH-01); the drawn circle is 24 px, an outline in the `--input` border (3:1, WCAG 1.4.11) whose
 * check mark shows while the press is down and on hover. Enter and Space press it like any button. A swipe on the row is
 * only the shortcut for it (`SwipeRow`, SG-TOUCH-03).
 */
export const RoundCheck = React.forwardRef<HTMLButtonElement, RoundCheckProps>(
  ({ className, writing = false, pending = false, onClick, ...props }, ref) => {
    const write = useTappedWrite(writing);
    const kept = useKeptFocus(ref, true);
    const busy = pending || write.tapped;
    return (
      <button
        ref={kept}
        type="button"
        {...props}
        aria-busy={busy || undefined}
        aria-disabled={busy || props["aria-disabled"] || undefined}
        className={cn(
          "group inline-flex size-11 shrink-0 items-center justify-center rounded-full " +
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
            "aria-disabled:cursor-not-allowed",
          className,
        )}
        onClick={writing || pending ? undefined : write.then(onClick)}
      >
        {busy ? (
          <Spinner className="size-6 text-primary" />
        ) : (
          <span
            aria-hidden="true"
            className={
              "flex size-6 items-center justify-center rounded-full border-2 border-input text-transparent " +
              "transition-[color,background-color,border-color] duration-(--motion-fast) ease-(--ease-enter) motion-reduce:transition-none " +
              "group-hover:text-primary group-active:border-primary group-active:bg-primary group-active:text-primary-foreground " +
              "forced-colors:border-[ButtonText] forced-colors:group-hover:text-[ButtonText]"
            }
          >
            <Check className="size-4" strokeWidth={3} />
          </span>
        )}
      </button>
    );
  },
);
RoundCheck.displayName = "RoundCheck";

/**
 * The check of a row whose task is done (US-QS-18): the same 44 px place and the filled circle, so the text does not move
 * when the row turns into its result and undo. It is decoration, no control: the result text and the undo say it.
 */
export function RoundCheckDone() {
  return (
    <span aria-hidden="true" className="inline-flex size-11 shrink-0 items-center justify-center">
      <span className="flex size-6 items-center justify-center rounded-full border-2 border-primary bg-primary text-primary-foreground forced-colors:border-[ButtonText]">
        <Check className="size-4" strokeWidth={3} />
      </span>
    </span>
  );
}
