import type { ReactNode } from "react";

/**
 * The content of a page (US-QS-15, SG-SHAPE-07, issue 3121): its sections stand in one column, 24 px apart, at the reading
 * width. The 16 px page margin comes from the shell's `<main>`, so the part adds none. A page passes no distance and no
 * class: the distance is the same on every page.
 */
export function PageSections(props: { children: ReactNode }) {
  return <div className="flex min-w-0 max-w-xl flex-col gap-6">{props.children}</div>;
}
