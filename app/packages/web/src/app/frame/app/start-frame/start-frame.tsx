import { useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import {
  BRAND_HREF,
  DEFAULT_BAR_SLOTS,
  DISCOVER_ADDRESS,
  DISCOVER_VIEW_KEY,
  FRIENDS_ADDRESS,
  OPERATOR_ADDRESS,
  barSlot,
  barWords,
  barWordsStyle,
  bottomBar,
  isTabStart,
  stackedItem,
  stackedLabel,
  stackedPill,
  startTitleOf,
  topBar,
} from "@/shared/patterns/navigation/nav-item";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { PageSkeleton } from "@/shared/patterns/states/page-skeleton/page-skeleton";
import { Skeleton } from "@/shared/ui/skeleton";
import {
  PageTitle,
  TitleRow,
} from "@/shared/patterns/navigation/page-header/page-title/page-title";
import { cn } from "@/shared/lib/utils";
import { useTitleGone } from "@/shared/patterns/navigation/page-header/large-title/title-gone";
import { TodaySkeletonBody } from "@/shared/patterns/skeletons/today-skeleton-body/today-skeleton-body";
import { FriendsPageBody } from "@/shared/patterns/skeletons/friends-page-body/friends-page-body";
import { OperatorRouteBody } from "@/account";
import { DiscoverBody } from "@/app/destinations/discover-area/discover-body/discover-body";
import { discoverViewOf, useSuggestionsOn } from "@/app/destinations/discover-area/discover-mode";
import { readStored } from "@/shared/platform/browser/storage";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/**
 * The skeleton body of the address, the body its route shows while it loads (issue 2230): "Heute" for the root and for
 * "Heute" (the root redirects there), "Betreiber" for its page, and since issue 2243 "Freunde" and "Entdecken" (the mode of
 * "Entdecken" from the address, the device and the switches, as the route's fallback reads it). Every other address keeps
 * the generic page skeleton; "Sammlung" among them, its bodies are not in the start chunk (issue 2243, measured).
 */
function StartBody(props: { pathname: string; search: string }) {
  // No account and no feature state before the shell loads: every function counts as on (`useFeature`), as the route's
  // fallback reads it then, so the start and the route pick the same mode (issue 2243).
  const suggestionsOn = useSuggestionsOn();
  const address = props.pathname === "/" ? BRAND_HREF : props.pathname;
  if (address === BRAND_HREF) return <TodaySkeletonBody />;
  if (address === OPERATOR_ADDRESS) return <OperatorRouteBody />;
  if (address === FRIENDS_ADDRESS) return <FriendsPageBody />;
  if (address === DISCOVER_ADDRESS)
    return (
      <DiscoverBody
        view={discoverViewOf(props.search, readStored(DISCOVER_VIEW_KEY) ?? null, suggestionsOn)}
      />
    );
  return <PageSkeleton />;
}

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
  const title = startTitleOf(pathname, narrow);
  return (
    <div className="mx-auto w-full min-w-0 max-w-180">
      <Stack dense>
        {title !== null ? <PageTitle title={title} large={isTabStart(pathname, narrow)} /> : null}
        <StartBody pathname={pathname} search={search} />
      </Stack>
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
  const title = startTitleOf(pathname, narrow);
  const inBar = title !== null && narrow;
  // The start page of a tab shows its large title in the content, and the bar holds its hidden place (US-QS-32, SG-HEAD-01);
  // the start can be taller than the window, so the bar's copy and its hairline follow the scroll here too.
  const large = isTabStart(pathname, narrow);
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
              <TitleRow title={title} inBar large={large} gone={gone} />
            </div>
          ) : (
            // No brand in the bar (SG-HEAD-02): the bar stays empty and holds the height of a title row.
            <div aria-hidden="true" className="min-h-[44px] min-w-0 flex-1" />
          )}
        </div>
        <main className="flex-1 px-4 pb-4 md:pb-6 tall-window:pb-[calc(5rem+env(safe-area-inset-bottom))] tall-window:lg:pb-6 pt-4 md:px-6 md:pt-6 xl:px-10">
          <div className="mx-auto w-full min-w-0 max-w-180">
            <Stack dense>
              {title !== null && (!inBar || large) ? (
                <TitleRow title={title} inBar={false} large={large} headingRef={heading} />
              ) : null}
              {body ?? <StartBody pathname={pathname} search={search} />}
            </Stack>
          </div>
        </main>
      </div>
      <StartBar />
    </div>
  );
}
