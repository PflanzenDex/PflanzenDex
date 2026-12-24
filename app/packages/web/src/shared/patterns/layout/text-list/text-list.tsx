import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

// The markers of the two kinds; the indent keeps them inside the box.
const KINDS = {
  bulleted: { element: "ul", marker: "list-disc" },
  numbered: { element: "ol", marker: "list-decimal" },
} as const;

/**
 * A list of short texts with markers (US-QS-15, SG-SHAPE-07, issue 3121): 4 px between the items, the marker inside an
 * indent of 20 px. `kind` `bulleted` is a `ul`, `numbered` an `ol` for steps in their order. The children are the `li`
 * elements. The text size is the one of the element around it. A page passes no distance and no class.
 */
export function TextList(props: { kind: keyof typeof KINDS; children: ReactNode }) {
  const { element: List, marker } = KINDS[props.kind];
  return (
    <List className={cn("m-0 flex min-w-0 flex-col gap-1 pl-5", marker)}>{props.children}</List>
  );
}
