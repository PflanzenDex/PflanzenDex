import type * as React from "react";
import { cn } from "@/shared/lib/utils";

/**
 * A box of a frame that scrolls inside itself when its content is taller than the room its `className` gives it (DS-61, QG-U8,
 * US-QS-32): marked as a scroll region, with its scroll kept inside it. The frame of a destination never scrolls for it, and a
 * control inside it gives the keyboard its access. The notice of an unknown layer address is one.
 */
export function PaneRegion({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-scroll-region=""
      className={cn("overflow-y-auto overscroll-contain", className)}
      {...rest}
    />
  );
}
