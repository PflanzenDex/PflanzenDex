import type { ReactNode } from "react";

/**
 * The two lines of one text pair (US-QS-15, SG-SHAPE-07, issue 3121), for example a term and its value: 4 px apart. A page
 * passes no distance and no class.
 */
export function TextPair(props: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-1">{props.children}</div>;
}
