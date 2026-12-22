import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

/**
 * The column of a page (US-QS-15, SG-SHAPE-07, issue 3121): its sections stand 24 px apart at the reading width (`max-w-xl`,
 * 576 px, DS-52). With `fill` it takes the rest of a flex column that scrolls or grows. With `side` it sets panes side by
 * side instead, 24 px apart, as tall as each other and as wide as the page. A page passes no distance and no class. The
 * shell owns the 16 px page margin (`app-shell`), and no page sets it again.
 */
export function PageSections(props: { fill?: boolean; side?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex min-w-0",
        !props.side && "max-w-xl flex-col",
        "gap-6",
        props.fill && "min-h-0 flex-1",
      )}
    >
      {props.children}
    </div>
  );
}
