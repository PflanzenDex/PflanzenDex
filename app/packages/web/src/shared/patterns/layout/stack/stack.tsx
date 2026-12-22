import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

/**
 * The parts of a group and the fields of a form (US-QS-15, SG-SHAPE-07, SG-FORM-01, issue 3121): one column, 12 px apart,
 * or 8 px with `dense`. A page passes no distance and no class.
 */
export function Stack(props: { dense?: boolean; children: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col", props.dense ? "gap-2" : "gap-3")}>
      {props.children}
    </div>
  );
}
