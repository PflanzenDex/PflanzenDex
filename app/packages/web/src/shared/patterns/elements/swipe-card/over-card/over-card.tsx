import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

/** The surface of a line that stands over a card: a bordered card surface; its text wraps, nothing is cut. */
export const overCardSurface =
  "rounded-control border border-border bg-card px-3 text-card-foreground";

/**
 * A card stack with one line that lies over its top (US-ENT-04, US-TAU-02, SG-FEED-05, SG-SHAPE-09): the result of the last
 * decision stands where the decided card stood, over the picture and over no control. The line takes no room, so nothing
 * moves when it comes or goes. It comes after the card in the DOM, so Tab reaches its button after the card and before the
 * decision row. Only its button takes a press: a drag that starts on its surface reaches the card (the grip of a
 * vertical swipe is at the top edge of the card).
 */
export function OverCard(props: {
  /** The card stack (`SwipeCard`). */
  children: ReactNode;
  /** The line over its top; `null` or absent: nothing. */
  line?: ReactNode;
  className?: string | undefined;
}) {
  return (
    <div className={cn("relative flex w-full min-w-0 flex-col", props.className)}>
      {props.children}
      <div className="pointer-events-none absolute inset-x-2 top-2 [&_button]:pointer-events-auto">
        {props.line}
      </div>
    </div>
  );
}
