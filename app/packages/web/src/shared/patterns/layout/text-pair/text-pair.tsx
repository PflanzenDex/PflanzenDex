import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { COLUMN_ALIGN, listReset, type PartElement } from "../part-element";

/**
 * Lines of text that belong together (US-QS-15, SG-SHAPE-07, issue 3121), 4 px apart: a title and its meta line, a term and
 * its value, a picture and its caption, a list of short facts. It takes any such column, two lines or more. `as` names the
 * element: `figure` keeps a `figcaption` its child, and `label` names a list. `align` places the lines at the start or in the
 * middle. A page passes no distance and no class.
 */
export function TextPair(props: {
  as?: PartElement | "figure";
  label?: string;
  align?: keyof typeof COLUMN_ALIGN;
  children: ReactNode;
}) {
  const Part = props.as ?? "div";
  return (
    <Part
      aria-label={props.label}
      className={cn(
        "flex min-w-0 flex-col gap-1",
        props.align && COLUMN_ALIGN[props.align],
        props.as === "figure" && "m-0",
        listReset(props.as),
      )}
    >
      {props.children}
    </Part>
  );
}
