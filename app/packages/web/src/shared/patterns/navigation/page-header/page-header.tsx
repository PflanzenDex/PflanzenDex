import { type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/shared/lib/utils";
import { useInLayer } from "@/shared/ui/layer-scope";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { useAppBarSlot, useBarClaim, useBarYielded } from "./app-bar-slot/app-bar-slot";
import { HeaderRow, type PageActions, type PageBack } from "./header-row/header-row";
import { LargeTitle } from "./large-title/large-title";
import { stickyHead } from "../nav-item";

export type { PageActions };
export { BarTextAction } from "./header-row/bar-text-action/bar-text-action";

type HeaderBase = {
  /** The page name: the one h1 of the page, unless `heading` is "h2" (a section below another page's h1). */
  title: ReactNode;
  heading?: "h1" | "h2";
  /** The id of the heading; a `FullView` names its region by it. */
  headingId?: string;
  /** From `lg`, where no top bar is, the head stays at the top (SG-LIST-02); `false` inside a card. */
  sticky?: boolean;
  /**
   * The row is the bar of a pane (US-QS-32, DS-59): drawn as a bar row, the chevron and the title on one row, the title
   * Headline (17 px semibold). The caller keeps it outside the scroll region of the pane, so it never scrolls away. It
   * never takes the top bar of the shell: only an h1 below `lg` goes there.
   */
  bar?: boolean;
  /** One action beside the title (DS-62: at most one per layer); `actions` takes up to two and replaces it. */
  action?: ReactNode;
  actions?: PageActions;
  /** A route fallback: its heading is not the page's own, so the focus waits for the page's heading (issue 1097). */
  fallback?: boolean;
  className?: string;
};

/** The header of a pushed page, a full view or a section: the way back, and for a form the object's name. */
type PlainHeader = HeaderBase & {
  large?: false;
  /** The way back, first in the row. Without it the header shows no back control. */
  back?: PageBack;
  /**
   * The object's name as the first line of a form (SG-HEAD-01): it stays in the content, never in the bar, Body semibold (17 px),
   * two lines at most.
   */
  subject?: ReactNode;
};

/**
 * The header of the start page of a tab (US-QS-32, SG-HEAD-01): the title is the large title in the content and moves into the top
 * bar when the content scrolls (below `lg`); the actions go into the bar. A start page has no way back and no subject, so the type
 * does not take them (the header would drop them silently). A pushed page and a sheet keep their title in the bar.
 */
type LargeHeader = HeaderBase & { large: true; back?: never; subject?: never };

export type PageHeaderProps = PlainHeader | LargeHeader;

/** The object's name as the first line of a form (SG-HEAD-01): inline, 17 px semibold, two lines, then cut. */
export const PAGE_SUBJECT_CLASS = "m-0 line-clamp-2 break-words text-base font-semibold";

/** The object's name of a form, inline in the content (SG-HEAD-01); the same element for every form that shows one. */
export function PageSubject(props: { children: ReactNode; className?: string }) {
  return <p className={cn(PAGE_SUBJECT_CLASS, props.className)}>{props.children}</p>;
}

/** Whether the header goes into the top bar: an h1 below `lg` (the tab bar's widths, 768 to 1023 px too) where a bar is on the page. */
function useInBar(heading: "h1" | "h2", element: HTMLElement | null): boolean {
  const narrow = !useIsLg();
  const yielded = useBarYielded();
  return heading === "h1" && narrow && element !== null && !yielded;
}

/**
 * The one header of a sub-page or a full-view page (US-QS-14, issue 1031, US-QS-32): the way back, the one h1 with the page
 * name and up to two actions, in one row. Below `lg` inside an app shell the row goes into the top bar and the bar shows
 * the page's title (SG-HEAD-01; the bar shows no brand, SG-HEAD-02); from `lg`, where the sidebar replaces the bars, it stays in the content. `heading="h2"` is a
 * section label and never goes into the bar.
 * `data-page-header` marks the row for tests and the page frame. `large` makes it the header of the start page of a tab: the
 * large title (`LargeTitle`).
 */
export function PageHeader(props: PageHeaderProps) {
  const state = useHeaderState(props);
  const { heading, inBar, owned, element, actions } = state;
  const className = cn(props.className, state.sticky && stickyHead);
  if (props.large === true && heading === "h1") {
    return (
      <LargeTitle
        title={props.title}
        headingId={props.headingId}
        fallback={props.fallback === true}
        actions={actions}
        inBar={inBar}
        owned={owned}
        element={element}
        className={className}
      />
    );
  }
  const row = (
    <HeaderRow
      inBar={inBar || props.bar === true}
      heading={heading}
      title={props.title}
      headingId={props.headingId}
      fallback={props.fallback === true}
      back={props.back}
      actions={actions}
      className={className}
    />
  );
  // A header in the bar renders only while it holds the bar's claim: one title in the bar, the first one mounted (issue 2230).
  const header = !inBar ? row : owned && element !== null ? createPortal(row, element) : null;
  return <WithSubject header={header} subject={props.subject} />;
}

/** The header, then the object's name of a form as its first line when there is one (SG-HEAD-01). */
function WithSubject(props: { header: ReactNode; subject: ReactNode }) {
  if (props.subject === undefined || props.subject === null) return props.header;
  return (
    <>
      {props.header}
      <PageSubject>{props.subject}</PageSubject>
    </>
  );
}

/** Where the header goes and what it carries: its level, the bar and its claim, whether the head sticks, and the actions. */
function useHeaderState(props: PageHeaderProps) {
  const heading = props.heading ?? "h1";
  const element = useAppBarSlot()?.element ?? null;
  const inBar = useInBar(heading, element);
  const owned = useBarClaim(inBar);
  const inLayer = useInLayer();
  const actions: readonly ReactNode[] = props.actions ?? (props.action ? [props.action] : []);
  return {
    heading,
    element,
    inBar,
    owned,
    actions,
    sticky: props.sticky !== false && !inBar && !inLayer,
  };
}
