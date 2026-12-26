import { useRef, type ReactNode, type Ref } from "react";
import { cn } from "@/shared/lib/utils";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import {
  barRow,
  barTitle,
  contentRow,
  contentTitle,
  largeTitle,
  largeTitleRow,
  largeTitleStyle,
} from "../../nav-item";
import { BarRow, useAppBarSlot, useBarClaim, useBarYielded } from "../app-bar-slot/app-bar-slot";
import { BAR_ROW_ONE, BAR_TITLE_ONE } from "../header-row/bar-classes";
import { barCopyFade, useTitleGone } from "../large-title/title-gone";

/**
 * The row of a page's title as its header draws it (SG-HEAD-01, issue 2230): the bar's row and title below `lg`, the
 * content's row and title from `lg`. A route fallback or the start frame shows the title with these classes, so the title
 * does not move when the page replaces it. It is the one h1 of the loading picture and is marked as a fallback, so the focus
 * waits for the page's own heading (RouteFocus).
 *
 * `large` is the start page of a tab (US-QS-32, SG-HEAD-01): the large title is the h1 in the content, and the bar's row holds
 * only the hidden place of the title's copy, which the page's header shows after the content has scrolled. The bar keeps the
 * height it has with the page, and a skeleton has no scroll to follow.
 *
 * `lead` holds the room of the way back before the title and `room` that of a trailing action after it (issue 2252): a
 * loading picture has no controls, only their boxes.
 */
export function TitleRow(props: {
  title: string;
  inBar: boolean;
  large?: boolean;
  /** The large title has gone behind the bar: the bar's copy shows (`useTitleGone`). */
  gone?: boolean;
  /** The ref of the large title, which `useTitleGone` watches. */
  headingRef?: Ref<HTMLHeadingElement>;
  lead?: ReactNode;
  room?: ReactNode;
}) {
  if (props.large === true && props.inBar)
    return (
      <div data-page-header="" className={barRow}>
        <span
          data-bar-title=""
          data-large={props.gone === true ? "false" : "true"}
          aria-hidden="true"
          className={cn(barTitle, barCopyFade(props.gone === true))}
        >
          {props.title}
        </span>
        {props.room}
      </div>
    );
  return (
    <div
      data-page-header=""
      data-large-title={props.large === true ? "" : undefined}
      className={cn(props.inBar ? BAR_ROW_ONE : contentRow, props.large === true && largeTitleRow)}
    >
      {props.lead}
      <h1
        ref={props.headingRef}
        data-route-fallback=""
        {...(props.large === true ? { style: largeTitleStyle(props.title) } : {})}
        className={
          props.large === true
            ? largeTitle
            : props.inBar
              ? BAR_TITLE_ONE
              : cn(contentTitle, "font-semibold text-xl")
        }
      >
        {props.title}
      </h1>
      {props.room}
    </div>
  );
}

/**
 * The title of a loading page below and from `lg` (issue 2230). Inside a shell with a bar it claims the bar like a page
 * header, and renders into the bar while it holds the claim, so the bar does not change between the start and the page;
 * without a bar, or from `lg`, it stays in the content. It is light (no button, no icon): the start frame and the Heute
 * skeleton both use it, and the start chunk must not load the page header. `large`: the start page of a tab, the title is
 * the large title in the content and the bar holds its hidden place (US-QS-32). `lead` and `room` as in `TitleRow`: the
 * trailing room goes where the actions go, into the bar below `lg`.
 */
export function PageTitle(props: {
  title: string;
  large?: boolean;
  lead?: ReactNode;
  room?: ReactNode;
}) {
  const narrow = !useIsLg();
  const bar = useAppBarSlot();
  const element = bar?.element ?? null;
  const yielded = useBarYielded();
  const inBar = narrow && element !== null && !yielded;
  const owned = useBarClaim(inBar);
  const large = props.large === true;
  // A loading page can be taller than the window: the bar's copy and its hairline follow the scroll as the page's header does.
  const heading = useRef<HTMLHeadingElement>(null);
  const gone = useTitleGone(heading, element, large && inBar && owned);
  const { title, lead, room } = props;
  const parts = { title, lead, room };
  if (!inBar) return <TitleRow {...parts} inBar={false} large={large} />;
  if (!owned) return null;
  if (!large)
    return (
      <BarRow element={element}>
        <TitleRow {...parts} inBar />
      </BarRow>
    );
  return (
    <>
      <TitleRow title={title} inBar={false} large headingRef={heading} />
      <BarRow element={element}>
        <TitleRow {...parts} inBar large gone={gone} />
      </BarRow>
    </>
  );
}
