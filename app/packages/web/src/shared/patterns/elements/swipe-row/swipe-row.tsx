import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { MOTION, cssVars } from "@/shared/patterns/elements/swipe-card/card-stack/card-stack";
import { useRowSwipe, type RowSwipeOptions } from "./use-row-swipe";

export type SwipeRowProps = RowSwipeOptions & {
  /** The frame of the row: its radius and shadow. It clips the mark that shows behind the row while it moves. */
  className?: string;
  /** The row that moves: its look and layout. */
  rowClassName?: string;
  children: ReactNode;
};

/**
 * A row of a task list that a swipe towards its trailing edge completes (issue 2434, US-QS-18): a shortcut for the round
 * check, which stays in the row (SG-TOUCH-03, WCAG 2.5.1). The row follows the finger and a mark shows behind it, whole
 * at the threshold. Under reduced motion nothing moves. `touch-pan-y` leaves the vertical pan to the browser, so the list
 * keeps scrolling. The gesture is `useRowSwipe`; an optional long press is the shortcut of a mode.
 */
export function SwipeRow(props: SwipeRowProps) {
  const { className, rowClassName, children, ...options } = props;
  const { handlers, drag } = useRowSwipe(options);
  return (
    <div className={cn("relative min-w-0 overflow-hidden", className)}>
      {drag !== null && (
        <span
          aria-hidden="true"
          data-swipe-mark=""
          data-reached={String(drag.progress >= 1)}
          className="absolute inset-y-0 start-0 flex w-(--mark-width) items-center overflow-hidden bg-accent ps-4 text-accent-foreground data-[reached=true]:bg-primary data-[reached=true]:text-primary-foreground forced-colors:border forced-colors:border-[CanvasText]"
          style={cssVars({ "--mark-width": `${Math.abs(drag.shift)}px` })}
        >
          <Check className="size-5 shrink-0" />
        </span>
      )}
      <div
        data-swipe-row=""
        // The row has a swipe of its own: no page or section swipe starts on it (SG-TOUCH-08, US-QS-34).
        data-keeps-swipe=""
        className={cn(
          "relative touch-pan-y translate-x-(--row-x)",
          drag === null ? MOTION : "transition-none",
          options.onLongPress && "select-none",
          rowClassName,
        )}
        style={cssVars({ "--row-x": `${drag?.shift ?? 0}px` })}
        {...handlers}
      >
        {children}
      </div>
    </div>
  );
}
