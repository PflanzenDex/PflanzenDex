import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { HEADING_TEXT, ROW_ACTION, STICKY, SURFACE, TOP } from "../group-classes";

// A long name breaks at a syllable with a hyphen where it is wider than the row, as at 200 % text (DS-63), and never runs sideways.
const LABEL = "text-base font-semibold text-foreground hyphens-auto [overflow-wrap:anywhere]";
/** The line under the heading: 14 px, muted (SG-TYPE-02). */
const SECONDARY = "m-0 text-sm text-muted-foreground";

export type GroupHeadProps = {
  /** The id of the heading, which names the section. */
  id: string;
  /** The id of the secondary line, which describes the section. */
  noteId: string;
  level: 2 | 3 | 4;
  label: ReactNode;
  /** A line of facts under the heading, outside it (F-0123). */
  secondary?: ReactNode;
  action?: ReactNode;
  sticky?: keyof typeof SURFACE | undefined;
};

/**
 * The head of a `GroupedList` section: the heading, the line of facts under it and the one action beside it. A plain
 * label is the bare heading. With a `sticky` surface or an `action` the head is one wrapping row (`data-group-heading`): the
 * heading and its line form one text box that keeps at least 8 rem, and the action moves below it where that does not
 * fit (issues 2524, 2322). The line is no part of the heading, so the heading stays the name of the section (F-0123).
 */
export function GroupHead(props: GroupHeadProps) {
  const Heading = `h${props.level}` as "h2" | "h3" | "h4";
  const action = props.action !== undefined;
  const row = action || props.sticky !== undefined;
  const line = props.secondary !== undefined;
  const heading = (
    <Heading
      id={props.id}
      className={cn(LABEL, row && "min-w-0", row && action && !line && HEADING_TEXT)}
    >
      {props.label}
    </Heading>
  );
  const text = line ? (
    <div className={cn("flex min-w-0 flex-col gap-0.5", action && HEADING_TEXT)}>
      {heading}
      <p id={props.noteId} className={SECONDARY}>
        {props.secondary}
      </p>
    </div>
  ) : (
    heading
  );
  if (!row) return text;
  return (
    <div
      data-group-heading=""
      className={cn(
        "flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1",
        props.sticky && [STICKY, TOP[props.sticky], SURFACE[props.sticky]],
      )}
    >
      {text}
      {action && <div className={ROW_ACTION}>{props.action}</div>}
    </div>
  );
}
