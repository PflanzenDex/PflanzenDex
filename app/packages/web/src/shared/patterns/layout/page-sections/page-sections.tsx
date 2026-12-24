import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

/**
 * The column of a page (US-QS-15, SG-SHAPE-07, issue 3121): its sections stand 24 px apart. It sets no width: the frame of the
 * page does, so the header and the sections end at the same edge (owner decision 2026-12-23, issue 3171). With `fill` it takes
 * the rest of a flex column that scrolls or grows. With `side` it sets panes side by side instead, 24 px apart and as tall as
 * each other. With `lead` the sections stand before a page's content (the notice of a frame) and end one section distance
 * before it. A page passes no distance and no class. The shell owns the 16 px page margin (`app-shell`), and no page sets it
 * again.
 */
export function PageSections(props: {
  fill?: boolean;
  side?: boolean;
  lead?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0",
        !props.side && "flex-col",
        "gap-6",
        props.fill && "min-h-0 flex-1",
        props.lead && "pb-6",
      )}
    >
      {props.children}
    </div>
  );
}
