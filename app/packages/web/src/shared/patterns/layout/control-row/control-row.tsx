import type { ReactNode } from "react";

/**
 * A row of buttons or chips (US-QS-15, SG-SHAPE-07, issue 3121): it wraps, and 8 px lie between its controls and between
 * its lines. A page passes no distance and no class.
 */
export function ControlRow(props: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-wrap items-center gap-2">{props.children}</div>;
}
