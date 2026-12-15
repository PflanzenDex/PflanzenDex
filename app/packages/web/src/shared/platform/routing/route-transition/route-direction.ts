// The direction of a route change (US-QS-14, SG-MOTION-09): a push slides the page in, a pop slides it out, a tab switch cuts.
import { navItems } from "@/shared/patterns/navigation/navigation/nav-list/nav-list";
import { isCurrent } from "@/shared/patterns/navigation/navigation/reselect-link/reselect-link";

type Where = { pathname: string; state: unknown };

/** What the history says about the change: its action (`PUSH`, `POP`, `REPLACE`) and the step in the stack (negative is back). */
export type How = { action: string; delta: number | null };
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
