import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { listReset, rowAlign, ROW_JUSTIFY, type PartElement, type RowPlace } from "../part-element";

/**
 * A row of controls (US-QS-15, SG-SHAPE-07, issue 3121): buttons, chips, or a picture and its text, always 8 px apart beside
 * each other and between their lines. It wraps, with their middles level. `nowrap` keeps one line. `stack` puts the buttons
 * under each other at full width on a phone and in a row from `sm`. `justify` sets the ends (`split`: the title left, the
 * action right), the middle or the end; `align` sets the tops, the baselines or the bottoms level. `as` names the element and
 * `label` names a list. A page passes no distance and no class.
 */
export function ControlRow(
  props: RowPlace & {
    as?: PartElement;
    label?: string;
    nowrap?: boolean;
    stack?: boolean;
    children: ReactNode;
  },
) {
  const Part = props.as ?? "div";
  return (
    <Part
      aria-label={props.label}
      className={cn(
        "flex min-w-0",
        props.stack
          ? "flex-col items-stretch sm:flex-row sm:flex-wrap sm:items-center"
          : [!props.nowrap && "flex-wrap", rowAlign(props.align)],
        "gap-2",
        props.justify && ROW_JUSTIFY[props.justify],
        listReset(props.as),
      )}
    >
      {props.children}
    </Part>
  );
}
