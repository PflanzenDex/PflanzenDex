import { useEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from "react";
import type { KeyboardShortcutMode } from "@pflanzendex/core";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { useOnline } from "@/shared/platform/browser/network";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { ScrollMemory } from "@/shared/platform/routing/scroll-memory/scroll-memory";
import {
  ShortcutProvider,
  useShortcuts,
} from "@/shared/platform/device/keyboard/shortcut-provider/shortcut-provider";
import { SHORTCUT_MODE } from "@/shared/platform/device/keyboard/keys";
import { SHORTCUT_TARGETS } from "./shortcut-targets";
import { ShortcutOverview } from "@/shared/platform/device/keyboard/shortcut-overview/shortcut-overview";
import { OverlayNotice } from "../../../shared/patterns/states/overlay-notice/overlay-notice";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./app-shell.de.json";
import { ToastProvider } from "../../../shared/patterns/states/toast/toast-provider/toast-provider";
import { AppBarSlotProvider } from "../../../shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot";
import { GlobalHeader } from "../global-header/global-header";
import { SideNav } from "../side-nav/side-nav";
import { MobileNavBar } from "../mobile-nav-bar/mobile-nav-bar";
import type { NavItem } from "../../../shared/patterns/navigation/nav-item";
import { useRememberBarSlots } from "../mobile-nav-bar/bar-slots";

const MAIN_ID = "inhalt";
const t = texts(table);

/** Room kept beyond a bar for the focus ring (2 px ring plus 2 px offset, doubled for sub-pixel rounding), US-QS-14. */
const FOCUS_RING_ROOM = 8;

/** The bar's real height plus the ring room; 0 while the bar is hidden (`display: none`), so rail and sidebar add none. */
function clearance(bar: Element | null | undefined): string {
  const height = bar?.getBoundingClientRect().height ?? 0;
  return `${height > 0 ? height + FOCUS_RING_ROOM : 0}px`;
}

/** The bar's real height without the ring room, as `--bar-height` for the pinned row (issue 2777). */
function barHeight(bar: Element | null | undefined): string {
  return `${bar?.getBoundingClientRect().height ?? 0}px`;
}

/**
 * The bottom padding of `main` for the bar, as the variable `--bar-reserve`: its real height plus the focus ring room, because
 * the class reserves 4 rem and a bar whose labels wrap is taller (93 px at 412 px wide): the last line of the content sat under
 * it. With the ring room a control in the last row keeps its focus ring above the bar at the end of the page (SG-LIST-02,
 * WCAG 2.4.11); measured at 360 x 640 the last row ended exactly on the bar's top edge before. Empty while the bar is hidden
 * (from `md`), so the classes of `main` apply again.
 */
function barReserve(bar: Element | null | undefined): string {
  const height = bar?.getBoundingClientRect().height ?? 0;
  return height > 0 ? `${height + FOCUS_RING_ROOM}px` : "";
}

/**
 * Keeps the focused element out from under the sticky header and the fixed bottom bar (US-QS-08, WCAG 2.4.11): the
 * real heights of both are written as variables (`--header-clearance`, `--bar-clearance`, `--bar-height`, `--bar-reserve`), because they
 * change with wrapping, safe areas and the `md` breakpoint. tokens.css applies them as scroll padding and bottom padding
 * of `main` only in the tall window (`tall-window`, from 30 rem of height, US-QS-14); below it the bars scroll with the
 * content. Variables, not inline padding, so the stylesheet decides; this component only measures.
 */
function useStickyScrollPadding(shell: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const root = shell.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const header = root.querySelector("header");
    const bar = root.querySelector("nav[data-bottom-bar]");
    const main = root.querySelector<HTMLElement>("main");
    // From `md` the header and the bar are `display: none` and measure 0, so rail and sidebar add no padding.
    const html = document.documentElement.style;
    const update = () => {
      html.setProperty("--header-clearance", clearance(header));
      html.setProperty("--bar-clearance", clearance(bar));
      html.setProperty("--bar-height", barHeight(bar));
      main?.style.setProperty("--bar-reserve", barReserve(bar));
    };
    const observer = new ResizeObserver(update);
    // The border box: a safe-area inset that changes (a phone browser going edge to edge) grows the bar by its padding
    // alone, which an observer of the content box never reports (issue 1818).
    for (const el of [header, bar]) if (el) observer.observe(el, { box: "border-box" });
    update();
    return () => {
      observer.disconnect();
      html.removeProperty("--header-clearance");
      html.removeProperty("--bar-clearance");
      html.removeProperty("--bar-height");
      main?.style.removeProperty("--bar-reserve");
    };
  }, [shell]);
}

/**
 * Says that the device is offline and what that means, as long as it lasts (US-QS-14, P-09, P-10). It is an overlay
 * above the bottom bar (DS-54): it covers the page and never moves it. The state is announced once when it begins
 * (DS-69). While a note of the announcer is on screen, the note takes this place: a buffered write already says that
 * the device is offline.
 */
function OfflineBanner() {
  const online = useOnline();
  const announcer = useAnnounce();
  const announce = announcer?.announce;
  useEffect(() => {
    if (!online) announce?.(t("offline.announce"));
  }, [online, announce]);
  if (online || announcer?.note) return null;
  return (
    <OverlayNotice variant="warning" title={t("offline.title")}>
      {t("offline.body")}
    </OverlayNotice>
  );
}

/** Moves the focus past the navigation to the main content (US-QS-08, WCAG 2.4.1), without touching the address. */
function skipToContent(event: MouseEvent<HTMLAnchorElement>) {
  const main = document.getElementById(MAIN_ID);
  if (!main) return;
  event.preventDefault();
  main.focus();
  main.scrollIntoView?.({ block: "start" });
}

/**
 * Page frame (US-QS-07, US-QS-14, DS-21, DS-22, DS-25): below `md` the brand header, the content and the bottom bar;
 * from `md` a navigation rail, from `xl` a labelled sidebar next to the content. `min-h-dvh`, no horizontal scroll,
 * and `main` keeps bottom padding for the bar (below `md`) plus the safe area. Gutters 16, 24 and 40 px. Above 1920 px
 * (`max-w-480`) the frame keeps its 1920 px layout and is centred; the page colour fills the sides (US-QS-14, issue 1160).
 * One `items` list is the single source of destinations for bar, rail and sidebar. The skip link comes first (US-QS-08).
 */
/** The overview of the shortcuts, opened by `?` and by the help entry; it reads the state of the shortcut provider (US-QS-11). */
function ShortcutOverviewLayer() {
  const s = useShortcuts();
  const off = s.mode === undefined || s.mode === SHORTCUT_MODE.disabled;
  return (
    <ShortcutOverview
      open={s.overviewOpen}
      onOpenChange={s.setOverviewOpen}
      rows={s.rows}
      off={off}
      returnFocusTo={s.overviewOpener}
    />
  );
}

export function AppShell({
  items,
  titleOf,
  shortcutMode,
  children,
}: {
  items: NavItem[];
  /** The page title of an address; with it the shell also moves the focus to the new view's heading (US-QS-09). */
  titleOf?: (pathname: string) => string;
  /** The keyboard shortcut mode of the account; `undefined` while it is not known: then no shortcut fires (US-QS-11). */
  shortcutMode?: KeyboardShortcutMode | undefined;
  children: ReactNode;
}) {
  const shell = useRef<HTMLDivElement>(null);
  useStickyScrollPadding(shell);
  // The start frame draws the words of this bar while the shell loads (issue 2230).
  useRememberBarSlots(items);
  return (
    <ShortcutProvider mode={shortcutMode} targets={SHORTCUT_TARGETS}>
      <AnnouncerProvider>
        <ToastProvider>
          <AppBarSlotProvider>
            <div
              ref={shell}
              className="mx-auto flex min-h-dvh w-full max-w-480 flex-col overflow-x-clip bg-background text-foreground md:flex-row"
            >
              <a
                href={`#${MAIN_ID}`}
                onClick={skipToContent}
                className="sr-only rounded-md bg-background font-semibold text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("skip")}
              </a>
              <SideNav items={items} />
              <div className="flex min-w-0 flex-1 flex-col">
                <GlobalHeader />
                <main
                  id={MAIN_ID}
                  tabIndex={-1}
                  className="flex-1 px-4 pb-4 md:pb-6 tall-window:pb-[var(--bar-reserve,calc(4rem+env(safe-area-inset-bottom)))] tall-window:md:pb-6 pt-4 md:px-6 md:pt-6 xl:px-10"
                >
                  {titleOf ? <RouteFocus titleOf={titleOf} /> : null}
                  <ScrollMemory />
                  {children}
                </main>
              </div>
              <OfflineBanner />
              <MobileNavBar items={items} />
              <ShortcutOverviewLayer />
            </div>
          </AppBarSlotProvider>
        </ToastProvider>
      </AnnouncerProvider>
    </ShortcutProvider>
  );
}
