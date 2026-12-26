import { useId, type MouseEventHandler, type ReactNode, type Ref } from "react";
import { cn } from "@/shared/lib/utils";
import { RowContent } from "./row-parts/row-parts";
import { RowElement } from "./row-parts/row-parts.element";
import { GroupHead } from "./group-head/group-head";
import { GROUP, HAIRLINE } from "./group-classes";
import { FOCUS, INTERACTIVE, objectRow, ROW, SURFACE, VALUE_ROW } from "./row-classes";

// The flat grouped list of the phone look (US-QS-32, SG-SHAPE-03): one rounded group on the page colour, rows separated
// by a hairline that starts at the text, no shadow (SG-SHAPE-05) and no group inside a group (SG-SHAPE-06). The group
// keeps its boundary in forced colors. The space between groups (24 px, SG-SHAPE-07) is the caller's.
const FOOTER = "text-sm text-muted-foreground";

export type GroupedListProps = {
  /** The name of the section; the section is labelled by it. Without a label the group has no name (the sign-out row). */
  label?: ReactNode;
  /**
   * A line of facts under the label, outside the heading (14 px, muted): the label names the section, the line describes it
   * ("Zone 3 (Stecklingslicht) · 5 Pflanzen" under "Wohnzimmer", F-0123). The section is described by it (`aria-describedby`).
   */
  secondary?: ReactNode;
  /** The heading level of the label: 2 below the page's one h1 (SG-HEAD-03), 3 or 4 inside a layer. */
  level?: 2 | 3 | 4;
  /** A quiet line under the group (14 px, muted), for example what the group does not show. */
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  /**
   * The label stays at the top of the scroll region while its group passes (SG-LIST-06): `page` on the page's surface, `layer`
   * on the surface of a sheet or a dialog.
   */
  sticky?: keyof typeof SURFACE;
  /**
   * One plain action beside the label, for example "Standort setzen" of the group whose value is unknown (SG-LIST-06). Where
   * the label would keep less than 8 rem (200 % text), the action moves below it, as in an object row (issues 2524, 2322).
   */
  action?: ReactNode;
  /** The caller brings the group's list (a `ScrollEntries`, an empty line): the children are not wrapped in a group `ul`. */
  free?: boolean;
  /** The key that names the section in the DOM (`data-group-key`); a scroll to a row of the page reads it (`scrollPageTo`). */
  groupKey?: string;
  ref?: Ref<HTMLElement>;
};

/**
 * A section of flat grouped rows (SG-SHAPE-03, SG-LIST-06): an optional label above one `ul` group and an optional
 * footer under it. Its rows are `GroupedRow`s. The label is a real heading, so the section can be reached by heading. A
 * section of a long grouped list has a `sticky` label and may bring its own list (`free`).
 */
export function GroupedList(props: GroupedListProps) {
  const id = useId();
  const noteId = useId();
  const head =
    props.label === undefined ? null : (
      <GroupHead
        id={id}
        noteId={noteId}
        level={props.level ?? 2}
        label={props.label}
        sticky={props.sticky}
        {...(props.secondary === undefined ? {} : { secondary: props.secondary })}
        {...(props.action === undefined ? {} : { action: props.action })}
      />
    );
  return (
    <section
      ref={props.ref}
      aria-labelledby={props.label === undefined ? undefined : id}
      aria-describedby={
        props.label === undefined || props.secondary === undefined ? undefined : noteId
      }
      {...(props.groupKey === undefined ? {} : { "data-group-key": props.groupKey })}
      className={cn("flex min-w-0 flex-col gap-2", props.className)}
    >
      {head}
      {props.free ? props.children : <ul className={GROUP}>{props.children}</ul>}
      {props.footer !== undefined && <p className={FOOTER}>{props.footer}</p>}
    </section>
  );
}

export type GroupedRowProps = {
  id?: string | undefined;
  /** Navigates: the row is a link to this address. Wins over `onClick` when both are given. */
  to?: string | undefined;
  /** The history state of the link: what the opened page may read about where it was opened from (`pushedState`). */
  linkState?: Record<string, unknown> | undefined;
  /** The link replaces the entry of the current address: a row in a layer that opens a page (SG-NAV-05). */
  replace?: boolean | undefined;
  /** Acts: the row is a button. */
  onClick?: MouseEventHandler<HTMLButtonElement> | undefined;
  /** The press writes at once: offline the row is inactive and says why below it (US-QS-30, SG-BTN-05). */
  needsNetwork?: boolean | undefined;
  /** Opens a layer: the button says so (`aria-haspopup`) and whether the layer is open (`aria-expanded`). */
  haspopup?: "dialog" | undefined;
  expanded?: boolean | undefined;
  /** The row of the open section: `aria-current="page"` and a semibold title, not colour alone (SG-COLOR-05). */
  current?: boolean | undefined;
  /**
   * `destructive` is a red action for a destructive step (SG-COLOR-04); it has no chevron. `warning` is the amber row of the
   * most urgent item of "Heute" (US-QS-18): the warning tokens, and no hover fill that would hide them.
   */
  tone?: "default" | "destructive" | "warning" | undefined;
  /**
   * `object` is a row of an object (a plant, a species, a wish; SG-LIST-03): the name wraps to two lines and clamps, the
   * meta line wraps to further lines and is never cut, and a link or button is named by its visible content in its visible
   * order (the title, then the meta and the trailing element). `list` (the default) is a settings row; its meta keeps its parts.
   */
  variant?: "list" | "object" | undefined;
  /** The row is no list item of its own: the host already wraps it in one (the list of `ScrollEntries` does); else it is an `li`. */
  bare?: boolean | undefined;
  /** 8 px above and below instead of 12 px, for a list that shows two whole rows on a 360 x 640 phone (SG-LIST-01, issue 1854). */
  dense?: boolean | undefined;
  /** An action stands beside the row (`ObjectRow` draws it): its one trailing element, so the chevron steps aside (SG-LIST-03, issue 2355). */
  hasAction?: boolean | undefined;
  /** A picture or an icon at the leading edge. */
  leading?: ReactNode;
  /** The row's name: 16 px, wraps and is never cut (SG-TYPE-05). */
  title: ReactNode;
  /** A sentence under the title, body text: what the thing does (SG-LIST-04, three levels). The title is then semibold. */
  body?: ReactNode | undefined;
  /** The line under the title, 14 px muted (SG-TYPE-02); it wraps between its " · " parts and never inside one (SG-TYPE-05). */
  meta?: ReactNode | undefined;
  /** A value (16 px, tabular) or another trailing element; neutral, never green (SG-COLOR-02). */
  trailing?: ReactNode;
  /**
   * A value that fits its row: at the trailing edge, on the line of the name, where the row is at least 18 rem wide; under the
   * name, on its own small line, where it is narrower (a phone at 200 % text). It is one element in the row, never a copy for
   * each width, so the row is named by it once (issue 2302). For a settings row (`list`); the chevron stays after it.
   */
  value?: ReactNode;
  /**
   * The accessible name of the link or button, where it adds a word to the visible text ("Vergleichswerte: ..."). It holds the
   * whole visible text in its order (WCAG 2.5.3, US-QS-32). Without it the content names the row.
   */
  label?: string | undefined;
};

/**
 * One row of a `GroupedList`: a link, a button or plain content. Every row that opens a view (a link) or a layer (a button)
 * shows the neutral chevron at the trailing edge, after its value, unless it is destructive or has a trailing element of
 * its own (a trailing element or an action beside an object row, SG-LIST-03: at most one). Plain content never shows one. A caller cannot
 * suppress it (SG-TOUCH-02, issue 2355).
 */
export function GroupedRow(props: GroupedRowProps) {
  const destructive = props.tone === "destructive";
  const warning = props.tone === "warning";
  const interactive = props.to !== undefined || props.onClick !== undefined;
  const object = props.variant === "object";
  const hasOwnTrailing = (object && props.trailing !== undefined) || props.hasAction === true;
  const chevron = interactive && !destructive && !hasOwnTrailing;
  const look = cn(
    ROW,
    object && objectRow(props.leading),
    props.dense && "py-2",
    props.value !== undefined && VALUE_ROW,
    interactive && (warning ? FOCUS : INTERACTIVE),
    props.current && "bg-muted",
    destructive && "text-destructive",
    warning && "bg-warning text-warning-foreground",
  );
  const row = (
    <RowElement
      id={props.id}
      to={props.to}
      linkState={props.linkState}
      replace={props.replace}
      onClick={props.onClick}
      needsNetwork={props.needsNetwork}
      haspopup={props.haspopup}
      expanded={props.expanded}
      current={props.current}
      label={props.label}
      look={look}
    >
      <RowContent
        leading={props.leading}
        title={props.title}
        body={props.body}
        meta={props.meta}
        trailing={props.trailing}
        value={props.value}
        current={props.current === true}
        destructive={destructive}
        warning={warning}
        chevron={chevron}
        object={object}
      />
    </RowElement>
  );
  return props.bare ? row : <li className={HAIRLINE}>{row}</li>;
}
