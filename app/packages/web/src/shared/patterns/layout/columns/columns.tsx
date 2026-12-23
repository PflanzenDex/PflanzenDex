import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { listReset } from "../part-element";

// The columns follow the width of their box, not of the window: a card grid in a pane gets the columns of the pane.
const KINDS = {
  // Fields of a form: one column, two from 28rem.
  fields: "grid-cols-1 items-start gap-3 @md:grid-cols-2",
  // Cards: one column, two from 28rem, three from 48rem.
  cards: "grid-cols-1 gap-3 @md:grid-cols-2 @3xl:grid-cols-3",
  // Two short fields, side by side at every width.
  pair: "grid-cols-2 items-start gap-3",
  // As many tiles of 104 px or more as fit.
  tiles: "grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-3",
  // Terms and values of a `dl`: under each other, side by side from 12rem (as `FactGrid`).
  terms:
    "grid-cols-1 gap-x-3 gap-y-1 [overflow-wrap:anywhere] @min-[12rem]:grid-cols-[auto_minmax(0,1fr)]",
  // Equal small cells: six to a line, twelve from 28rem.
  cells: "grid-cols-6 gap-2 @md:grid-cols-12",
} as const;

/**
 * Parts in columns (US-QS-15, SG-SHAPE-07, issue 3121). `kind` names the arrangement and its distances. `as` names the grid
 * element, and `label` names a list. A page passes no distance and no class.
 */
export function Columns(props: {
  kind: keyof typeof KINDS;
  as?: "div" | "ul" | "ol" | "dl";
  label?: string;
  children: ReactNode;
}) {
  const Grid = props.as ?? "div";
  return (
    <div className="@container w-full min-w-0">
      <Grid
        aria-label={props.label}
        className={cn(
          "grid min-w-0",
          KINDS[props.kind],
          props.as === "dl" && "m-0",
          listReset(props.as),
        )}
      >
        {props.children}
      </Grid>
    </div>
  );
}
