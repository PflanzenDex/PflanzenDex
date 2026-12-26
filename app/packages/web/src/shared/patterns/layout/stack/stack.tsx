import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { COLUMN_ALIGN, listReset, type PartElement } from "../part-element";

/**
 * A column of parts that belong together (US-QS-15, SG-SHAPE-07, SG-FORM-01, issue 3121): 12 px between them, the distance of
 * two fields of a form and of two related parts; `dense` is 8 px, for parts that read as one unit, and `state` is 16 px, the
 * parts of a state that fills a page (SG-STATE-09). `as` names the element
 * (`span` inside a `label`), and `label` names a list. `align` places the parts at the start or in the middle instead of
 * stretching them, and `fill` takes the rest of a flex column. A page passes no distance and no class.
 */
export function Stack(props: {
  as?: PartElement;
  label?: string;
  dense?: boolean;
  state?: boolean;
  align?: keyof typeof COLUMN_ALIGN;
  fill?: boolean;
  children: ReactNode;
}) {
  const Part = props.as ?? "div";
  return (
    <Part
      aria-label={props.label}
      className={cn(
        "flex min-w-0 flex-col",
        props.state ? "gap-4" : props.dense ? "gap-2" : "gap-3",
        props.align && COLUMN_ALIGN[props.align],
        props.fill && "min-h-0 flex-1",
        listReset(props.as),
      )}
    >
      {props.children}
    </Part>
  );
}
