import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/shared/lib/utils";
import { barRow, contentRow, largeTitle, largeTitleRow, largeTitleStyle } from "../../nav-item";
import { HeaderActions, barTitleClass } from "../header-row/header-row";

/**
 * Whether the large title has left the window under the top bar (SG-HEAD-01): then the bar shows the title, and when the
 * content is back at the top the bar shows none and the large title stands again. The observer's root starts at the bar's
 * lower edge, so the title counts as gone when it has gone behind the bar, not when it has left the window. Without an
 * observer (an old browser, a test) the title stays large: the page is complete, the bar only shows no copy of the title.
 */
export function useTitleGone(
  title: RefObject<HTMLElement | null>,
  bar: HTMLElement | null,
  active: boolean,
): boolean {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const target = title.current;
    if (!active || !target || typeof IntersectionObserver === "undefined") return;
    let observer: IntersectionObserver | null = null;
    const watch = () => {
      observer?.disconnect();
      const edge = Math.max(
        0,
        Math.round(bar?.closest("header")?.getBoundingClientRect().bottom ?? 0),
      );
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry) setGone(!entry.isIntersecting && entry.boundingClientRect.bottom <= edge + 1);
        },
        { rootMargin: `-${edge}px 0px 0px 0px` },
      );
      observer.observe(target);
    };
    watch();
    // The bar grows with the text size and the window: the edge is read again.
    window.addEventListener("resize", watch);
    return () => {
      window.removeEventListener("resize", watch);
      observer?.disconnect();
      setGone(false);
    };
  }, [title, bar, active]);
  return gone;
}

/**
 * The row of the bar while a large title stands in the content (SG-HEAD-01): the bar's own title, which shows only after the
 * large title has moved up under the bar, and the trailing actions. The title here is a copy for the eye, hidden from assistive
 * technology: the page's one h1 is the large title in the content, and a screen reader reads it there. The fade is a
 * transition of the opacity that reduced motion ends at once (SG-MOTION-02).
 */
function LargeBarRow(props: { title: ReactNode; gone: boolean; actions: readonly ReactNode[] }) {
  return (
    <div data-page-header="" className={barRow}>
      <span
        data-bar-title=""
        data-large={props.gone ? "false" : "true"}
        aria-hidden="true"
        className={cn(
          barTitleClass(props.actions.length > 0),
          "transition-opacity duration-(--motion-base) motion-reduce:transition-none",
          props.gone ? "opacity-100" : "invisible opacity-0",
        )}
      >
        {props.title}
      </span>
      <HeaderActions nodes={props.actions} />
    </div>
  );
}

/**
 * The header of the start page of a tab (US-QS-32, SG-HEAD-01): the large title, the page's one h1, in the content. Below `md`
 * inside the shell the trailing actions and the title's copy go into the top bar (the bar claims it like any header); from
 * `md`, where no top bar is, the actions stand beside the large title, and the row stays at the top of the window as the head of every page does (SG-LIST-02). A header that
 * does not hold the bar's claim renders nothing, so the page has one h1 while a skeleton and the page are mounted together.
 */
export function LargeTitle(props: {
  title: ReactNode;
  headingId: string | undefined;
  fallback: boolean;
  actions: readonly ReactNode[];
  inBar: boolean;
  owned: boolean;
  element: HTMLElement | null;
  className: string | undefined;
}) {
  const { inBar, owned, element, actions } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const gone = useTitleGone(heading, element, inBar && owned);
  if (inBar && !owned) return null;
  return (
    <>
      <div
        data-page-header=""
        data-large-title=""
        className={cn(contentRow, largeTitleRow, props.className)}
      >
        <h1
          ref={heading}
          {...(props.headingId ? { id: props.headingId } : {})}
          {...(props.fallback ? { "data-route-fallback": "" } : {})}
          style={largeTitleStyle(props.title)}
          className={cn(
            largeTitle,
            // Beside an action the title is at least its longest word, so the action wraps under it, as in `titleMinimum`.
            !inBar && actions.length > 0 && "min-w-min [overflow-wrap:normal]",
          )}
        >
          {props.title}
        </h1>
        {inBar ? null : <HeaderActions nodes={actions} />}
      </div>
      {inBar && element !== null
        ? createPortal(<LargeBarRow title={props.title} gone={gone} actions={actions} />, element)
        : null}
    </>
  );
}
