import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { cn } from "@/shared/lib/utils";
import { CURRENT, ROW } from "../account-index.row";

/**
 * One row of the Konto index that opens a page (US-QS-17): its content, then a chevron. `current` marks the row of the open
 * section beside the index by `aria-current`, a bar and bold text, not by colour alone.
 */
export function Row(props: { to: string; id?: string; current?: boolean; children: ReactNode }) {
  return (
    <Link
      {...(props.id ? { id: props.id } : {})}
      to={props.to}
      aria-current={props.current ? "page" : undefined}
      className={cn(ROW, props.current && CURRENT)}
    >
      {props.children}
      <ChevronRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
