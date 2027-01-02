// The direction of a route change (US-QS-14, SG-MOTION-09): a push slides the page in, a pop slides it out, a tab switch cuts.
import { barAddress } from "@/shared/patterns/navigation/lock-origin";
import { navItems } from "@/shared/patterns/navigation/navigation/nav-list/nav-list";
import { isCurrent } from "@/shared/patterns/navigation/navigation/reselect-link/reselect-link";

type Where = { pathname: string; state: unknown };

/**
 * What the history says about the change: its action (`PUSH`, `POP`, `REPLACE`), the step in the stack (negative is back)
 * and whether it is the last step of a tab switch (`useTabSwitch`), which is judged by where it ends alone.
 */
export type How = { action: string; delta: number | null; tabSwitch?: boolean };
type Direction = "push" | "pop" | "tab";

/**
 * The tabs of the bar, as the bar builds them (`navItems`): the five destinations, and "Konto" with the pages of a role it
 * also holds. Read at the first change, so the start does not build them.
 */
let bar: ReturnType<typeof navItems> | undefined;
const tabs = () => (bar ??= navItems({ reviewer: true, operator: true }));
const tabOf = (pathname: string) => tabs().findIndex((item) => isCurrent(pathname, item));
/** The start page of a tab: its own address, not a page pushed below it. */
const isStart = (pathname: string) => tabs().some((item) => item.href === pathname);

/**
 * Where a move goes, from the history and the two addresses. In one tab (and among addresses that belong to no tab) a step
 * forward is a `push` and a step back a `pop`; a forward step in the browser history counts as a push. A move to another tab is
 * a `tab` switch and cuts, unless it goes into a page pushed below a tab (a link from "Heute" to a plant: `push`) or leaves such a
 * page by Back (`pop`): the bar takes a keeper to a start page, so it is never a step in a stack (HIG: a tab is a place of
 * its own). A `REPLACE` has no direction; the router does not ask for it.
 */
export function routeDirection(from: Where, to: Where, how: How): Direction {
  const back = how.action === "POP" && (how.delta ?? -1) < 0;
  if (tabOf(from.pathname) === tabOf(to.pathname) || !isStart(back ? from.pathname : to.pathname))
    return back ? "pop" : "push";
  return "tab";
}

/**
 * Whether a tab switch goes from a page pushed below a tab to that tab's start page: the tap on the selected tab (SG-NAV-03),
 * the one switch that is a step back and slides as one (SG-MOTION-10, issue 3425). The tab of the page is the one the bar
 * shows as selected (a lock view keeps the tab it was opened from).
 */
export function isBackToTabStart(from: Where, to: Where): boolean {
  return (
    !isStart(from.pathname) &&
    isStart(to.pathname) &&
    tabOf(barAddress(from.pathname, from.state)) === tabOf(to.pathname)
  );
}
