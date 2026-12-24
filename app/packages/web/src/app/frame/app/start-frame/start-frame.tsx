import { useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import {
  DEFAULT_BAR_SLOTS,
  barSlot,
  barWords,
  barWordsStyle,
  bottomBar,
  stackedItem,
  stackedLabel,
  stackedPill,
  topBar,
} from "@/shared/patterns/navigation/nav-item";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { Skeleton } from "@/shared/ui/skeleton";
import {
  PageTitle,
  TitleRow,
} from "@/shared/patterns/navigation/page-header/page-title/page-title";
import { cn } from "@/shared/lib/utils";
import { useTitleGone } from "@/shared/patterns/navigation/page-header/large-title/title-gone";
import { StartColumn, useStartPage, type StartPage } from "./start-page/start-page";

/**
 * The bottom bar of the start: the same box as the shell's bar, with its five tabs (`DEFAULT_BAR_SLOTS`, SG-NAV-01). The pill
 * has the classes of the not-selected pill, the label words are the words of the bar in transparent ink on the skeleton, so a
 * label that wraps at 200 % text takes the same height (issue 2230). The bar carries the custom property of the longest word of
 * the five, so the words share one size, as the shell's do (issue 2806).
 */
function StartBar() {
  return (
    <div
      aria-hidden="true"
      data-start-bar=""
      className={bottomBar}
      style={barWordsStyle(DEFAULT_BAR_SLOTS)}
    >
      {DEFAULT_BAR_SLOTS.map((label) => (
        <span key={label} className={cn(stackedItem, barSlot, stackedLabel(false), "flex-1")}>
          <span
            className={cn(stackedPill(false), "animate-pulse bg-muted motion-reduce:animate-none")}
          />
          <span
            className={cn(
              barWords,
              "rounded-control bg-muted text-transparent animate-pulse motion-reduce:animate-none",
            )}
          >
            {label}
          </span>
        </span>
      ))}
    </div>
  );
}

/**
 * The page skeleton of the address while the shell's routes load (SG-STATE-02, issue 1876, issue 2230): the title in the top bar
 * below `lg` (it claims the bar), from `lg` in the content, then the body of the address. The shell shows it until the route's
 * own skeleton is there, so the start is one picture.
 */
export function StartPageSkeleton() {
  const { pathname, search } = useLocation();
  const narrow = !useIsLg();
  const page = useStartPage(pathname, search, narrow);
  const { title, large, lead, room } = page;
  return (
    <div className="mx-auto w-full min-w-0 max-w-180">
      <StartColumn
        page={page}
        title={title !== null ? <PageTitle {...{ title, large, lead, room }} /> : null}
        body={page.body}
      />
    </div>
  );
}

/**
 * The frame of the signed-in app while it starts (SG-STATE-02, owner answer Q-27, issue 1876): the top bar (no brand,
 * SG-HEAD-02) and the bottom bar below `lg` and the sidebar from `lg` (US-QS-32, no rail), with the page skeleton in the main column. It has
 * the boxes of `AppShell` (the same classes for frame, header, main and bar), so nothing moves when the shell replaces it,
 * and it shows through the session check and while the code of the shell loads. It is drawn, not operable: the bars have
 * no links yet, so it holds no control and no landmark for them. The top bar carries the title of the address where the
 * page has one, as the page does (issue 2230); the root shows "Heute", where it redirects.
 * `body` replaces the skeleton in the main column: a failed account load shows its error there, inside both bars (F-0059, Q03).
 */
export function StartFrame({ body }: { body?: ReactNode }) {
  const { pathname, search } = useLocation();
  const narrow = !useIsLg();
  const start = useStartPage(pathname, search, narrow);
  // An error in the main column is no loading picture: no room pulses beside it.
  const page: StartPage =
    body === undefined ? start : { ...start, flush: false, lead: null, room: null, body };
  // The start page of a tab shows its large title in the content, and the bar holds its hidden place (US-QS-32, SG-HEAD-01);
  // the start can be taller than the window, so the bar's copy and its hairline follow the scroll here too.
  const { title, large, lead, room } = page;
  const inBar = title !== null && narrow;
  const heading = useRef<HTMLHeadingElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const gone = useTitleGone(heading, slot, large && inBar);
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-480 flex-col overflow-x-clip bg-background text-foreground lg:flex-row">
      <div
        aria-hidden="true"
        className="sticky top-0 hidden h-dvh w-[248px] shrink-0 border-r border-border bg-card px-3 pt-3 lg:block"
      >
        <Skeleton className="h-11 w-40" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className={topBar}>
          {inBar && title !== null ? (
            <div data-app-bar-slot="" ref={setSlot} className="flex min-w-0 flex-1 items-center">
              <TitleRow {...{ title, large, lead, room, gone }} inBar />
            </div>
          ) : (
            // No brand in the bar (SG-HEAD-02): the bar stays empty and holds the height of a title row.
            <div aria-hidden="true" className="min-h-[44px] min-w-0 flex-1" />
          )}
        </div>
        <main className="flex-1 px-4 pb-4 md:pb-6 tall-window:pb-[calc(5rem+env(safe-area-inset-bottom))] tall-window:lg:pb-6 pt-4 md:px-6 md:pt-6 xl:px-10">
          <div className="mx-auto w-full min-w-0 max-w-180">
            <StartColumn
              page={page}
              title={
                title !== null && (!inBar || large) ? (
                  <TitleRow
                    {...{ title, large }}
                    {...(inBar ? {} : { lead, room })}
                    inBar={false}
                    headingRef={heading}
                  />
                ) : null
              }
              body={page.body}
            />
          </div>
        </main>
      </div>
      <StartBar />
    </div>
  );
}
