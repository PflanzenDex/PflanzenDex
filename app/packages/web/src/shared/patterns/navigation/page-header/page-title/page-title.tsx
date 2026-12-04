import { createPortal } from "react-dom";
import { cn } from "@/shared/lib/utils";
import { useIsMd } from "@/shared/platform/browser/use-breakpoint";
import {
  barRow,
  barTitle,
  contentRow,
  contentTitle,
  largeTitle,
  largeTitleRow,
  largeTitleStyle,
} from "../../nav-item";
import { useAppBarSlot, useBarClaim, useBarYielded } from "../app-bar-slot/app-bar-slot";

/**
 * The row of a page's title as its header draws it (SG-HEAD-01, issue 2230): the bar's row and title below `md`, the
 * content's row and title from `md`. A route fallback or the start frame shows the title with these classes, so the title
 * does not move when the page replaces it. It is the one h1 of the loading picture and is marked as a fallback, so the focus
 * waits for the page's own heading (RouteFocus).
 *
 * `large` is the start page of a tab (US-QS-32, SG-HEAD-01): the large title is the h1 in the content, and the bar's row holds
 * only the hidden place of the title's copy, which the page's header shows after the content has scrolled. The bar keeps the
 * height it has with the page, and a skeleton has no scroll to follow.
 */
export function TitleRow(props: { title: string; inBar: boolean; large?: boolean }) {
  if (props.large === true && props.inBar)
    return (
      <div data-page-header="" className={barRow}>
        <span
          data-bar-title=""
          data-large="true"
          aria-hidden="true"
          className={cn(barTitle, "invisible")}
        >
          {props.title}
        </span>
      </div>
    );
  return (
    <div
      data-page-header=""
      data-large-title={props.large === true ? "" : undefined}
      className={cn(props.inBar ? barRow : contentRow, props.large === true && largeTitleRow)}
    >
      <h1
        data-route-fallback=""
        {...(props.large === true ? { style: largeTitleStyle(props.title) } : {})}
        className={
          props.large === true
            ? largeTitle
            : props.inBar
              ? barTitle
              : cn(contentTitle, "font-semibold text-xl")
        }
      >
        {props.title}
      </h1>
    </div>
  );
}

/**
 * The title of a loading page below and from `md` (issue 2230). Inside a shell with a bar it claims the bar like a page
 * header, and renders into the bar while it holds the claim, so the brand does not show between the start and the page;
 * without a bar, or from `md`, it stays in the content. It is light (no button, no icon): the start frame and the Heute
 * skeleton both use it, and the start chunk must not load the page header. `large`: the start page of a tab, the title is
 * the large title in the content and the bar holds its hidden place (US-QS-32).
 */
export function PageTitle(props: { title: string; large?: boolean }) {
  const narrow = !useIsMd();
  const bar = useAppBarSlot();
  const element = bar?.element ?? null;
  const yielded = useBarYielded();
  const inBar = narrow && element !== null && !yielded;
  const owned = useBarClaim(inBar);
  const large = props.large === true;
  if (!inBar) return <TitleRow title={props.title} inBar={false} large={large} />;
  if (!owned) return null;
  if (!large) return createPortal(<TitleRow title={props.title} inBar />, element);
  return (
    <>
      <TitleRow title={props.title} inBar={false} large />
      {createPortal(<TitleRow title={props.title} inBar large />, element)}
    </>
  );
}
