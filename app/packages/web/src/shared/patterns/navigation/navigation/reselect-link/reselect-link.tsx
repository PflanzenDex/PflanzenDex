import type { ReactNode } from "react";
import { Link, useLocation, type LinkProps } from "react-router";
import { writeStored } from "@/shared/platform/browser/storage";
import { motionReduced } from "@/shared/platform/device/motion/motion-setting";
import { placeOf, RESUME_PLACE } from "@/shared/platform/routing/scroll-memory/scroll-memory";
import { isPlainClick, useTabSwitch } from "@/shared/platform/routing/tab-stack/tab-stack";
import { barAddress } from "../../lock-origin";
import { DISCOVER_VIEW_KEY, type NavItem } from "../../nav-item";
import { SAMMLUNG_VIEW_KEY } from "../sammlung-address";

/**
 * The per-device copy of the mode of "Sammlung" and "Entdecken" (DS-10; the address always wins). The view modules read the
 * keys from here, beside the link that writes them (issue 2242). Both keys live in light modules, which the start frame
 * reads (issue 2243, issue 2252).
 */
export { SAMMLUNG_VIEW_KEY };

/**
 * What a tap on the current destination does besides going to its start (SG-NAV-03, US-QS-32): "Sammlung" opens its plants
 * and remembers them, "Entdecken" its suggestions. The addresses are those of `PATHS` in the navigation; the other
 * destinations start at their own address. Here, with the link that applies it, so the start frame does not carry it (issue 2242).
 */
export const START_MODES: Partial<Record<string, Pick<NavItem, "start" | "remember">>> = {
  collection: {
    start: "/collection?view=plants",
    remember: { key: SAMMLUNG_VIEW_KEY, value: "plants" },
  },
  discover: {
    start: "/discover?view=suggestions",
    remember: { key: DISCOVER_VIEW_KEY, value: "suggestions" },
  },
};

export const isActivePath = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");

/**
 * Scrolls the page to its top: the page is the one scroll view (SG-LIST-02), so the window moves. Smooth, unless the person
 * asked for reduced motion (US-QS-33).
 */
function scrollToTop(): void {
  window.scrollTo({ top: 0, behavior: motionReduced() ? "auto" : "smooth" });
}

/** What a link says about itself to its class and its children: whether it is the current destination (SG-NAV-01). */
type ReselectState = { isActive: boolean };

/**
 * Whether a destination is the current one: its own path, the pages below it and the addresses it also holds (`NavItem.alsoOn`).
 * The route transition asks it too, to tell a switch between tabs from a step inside one (US-QS-14).
 */
export const isCurrent = (pathname: string, item: NavItem): boolean =>
  isActivePath(pathname, item.href) ||
  (item.alsoOn ?? []).some((address) => isActivePath(pathname, address));

/**
 * A link to a destination of the navigation (SG-NAV-03, owner answer Q07, US-QS-32). A tap on the destination that is current
 * does not follow the link: away from its start page it goes there, and the mode it remembers on this device is set (the
 * plants of "Sammlung", the suggestions of "Entdecken"); on the start page the page scrolls to the top. The focus stays on
 * the link (the state `keepFocus`, RouteFocus moves nothing). Other destinations and modified clicks follow the link. The
 * address is the destination's `href` (`leadsTo` while it is switched off); `onClick` runs first, as on a link. A tab that is chosen
 * takes the place directly above "Heute" in the history, so Back at its start page goes to "Heute" (`useTabSwitch`, SG-NAV-05);
 * one that was shown before comes back at the address and the scroll position it was left at (`placeOf`, SG-NAV-02).
 * The destination is current on its own pages and on
 * the addresses it also holds (`isCurrent`): "Konto" on "Prüfliste" and "Betreiber" (SG-NAV-01); the link then says so with
 * `aria-current` and to its class and children. Shared by the bottom bar and the side navigation.
 */
export function ReselectLink({
  item,
  onClick,
  className,
  children,
  ...props
}: Omit<LinkProps, "to" | "className" | "children"> & {
  item: NavItem;
  className: (state: ReselectState) => string;
  children: ReactNode | ((state: ReselectState) => ReactNode);
}) {
  const { pathname, search, state: entryState } = useLocation();
  const switchTab = useTabSwitch();
  // A lock view keeps the destination it was opened from selected (SG-NAV-06).
  const state: ReselectState = { isActive: isCurrent(barAddress(pathname, entryState), item) };
  // A destination that is switched off leads where it can be switched on; `href` still decides which tab is current.
  const target = item.leadsTo ?? item.href;
  return (
    <Link
      {...props}
      to={target}
      aria-current={state.isActive ? "page" : undefined}
      className={className(state)}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || !isPlainClick(event)) return;
        event.preventDefault();
        if (!state.isActive) {
          // A tab keeps its state (SG-NAV-02, issue 3216): the address it showed last, with its mode and filter, at its place.
          const place = item.leadsTo ? undefined : placeOf(item.href);
          if (!place) switchTab(target);
          else switchTab(item.href + place.search, place.scrolled ? { [RESUME_PLACE]: true } : {});
          return;
        }
        if (item.remember) writeStored(item.remember.key, item.remember.value);
        const start = item.start ?? target;
        if (pathname + search === start) scrollToTop();
        else switchTab(start, { keepFocus: true });
      }}
    >
      {typeof children === "function" ? children(state) : children}
    </Link>
  );
}
