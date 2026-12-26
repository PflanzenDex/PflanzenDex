import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { listReset, rowAlign, ROW_JUSTIFY, type PartElement, type RowPlace } from "../part-element";

/**
 * Values side by side that wrap (US-QS-15, SG-SHAPE-07, issue 3121): the facts of a meta line, a legend, a title and its
 * count. They stand 8 px apart beside each other and 4 px apart between their lines. `justify` and `align` place them as in
 * `ControlRow`, `as` names the element and `label` names a list. Buttons and chips take `ControlRow`. A page passes no
 * distance and no class.
 */
export function MetaLine(
  props: RowPlace & { as?: PartElement; label?: string; children: ReactNode },
) {
  const Part = props.as ?? "div";
  return (
    <Part
      aria-label={props.label}
      className={cn(
        "flex min-w-0 flex-wrap",
        rowAlign(props.align),
        "gap-x-2 gap-y-1",
        props.justify && ROW_JUSTIFY[props.justify],
        listReset(props.as),
      )}
    >
      {props.children}
    </Part>
  );
}
