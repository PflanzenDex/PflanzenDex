import type { CSSProperties, ReactNode } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./navigation.de.json";

const ui = texts(table);
/** One navigation destination: data only, never a module or domain object (DS-44). */
export type NavItem = {
  href: string;
  /** German label shown next to or under the icon. */
  label: string;
  /** Decorative icon; the label carries the meaning (DS-17). */
  icon: ReactNode;
  /** Text mark of a destination that is not open yet ("Bald", "Noch gesperrt"); the label itself never changes (US-ONB-05, NFR-13). */
  note?: string;
  /**
   * Where a tap goes instead of `href` while the destination itself is switched off: it keeps its place and says so in its note,
   * and leads to the answer: who switched it off and, for the keeper's switch, where to turn it on (SG-NAV-01, SG-NAV-06,
   * P-09). `href` still names the destination and decides which tab is current.
   */
  leadsTo?: string;
  /**
   * Addresses outside the destination's own path whose pages still belong to it: the item is the current one there too, and a
   * tap on it goes to its start (SG-NAV-01). "Konto" holds the pages "Prüfliste" and "Betreiber" in its stack.
   */
  alsoOn?: readonly string[];
  /** The address a tap on this destination goes to while it is the current one (SG-NAV-03); `href` when not set. */
  start?: string;
  /** The mode a tap on the current destination remembers on this device, e.g. "plants" for "Sammlung" (SG-NAV-03). */
  remember?: { key: string; value: string };
};

/** The look of an item of the bottom bar: a 56x30 px pill behind a 24 px icon, the label under it (ADR 0011 decision 6). */
export const stackedItem =
  "group flex min-h-[44px] shrink-0 min-w-[44px] flex-col items-center justify-center gap-1 px-0.5 py-1 text-center text-xs " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The pill is the selection: its accent fill and a 1 px boundary in primary, which reaches 3:1 against the card of the bar
 * in both schemes (SG-COLOR-06: 6.46:1 in light, 10.04:1 in dark). The label's weight (600 against 400) and `aria-current`
 * repeat it, so colour is never alone (DS-19, SG-COLOR-05). `w-14` is 3.5 rem, so it doubles with the text size;
 * `max-w-full` keeps it inside its slot of the bar at 200 % text (issue 1019: it stuck out of the bar at the right edge).
 * `relative` lets the lock mark sit on the icon's corner; `[&>svg]` sizes only the direct icon in px (SG-ICON-01, 24 px),
 * so the mark's own glyph keeps its size.
 */
export const stackedPill = (active: boolean) =>
  "relative flex h-[30px] w-14 max-w-full items-center justify-center rounded-full border [&>svg]:size-[24px] " +
  (active
    ? "border-primary bg-accent text-accent-foreground forced-colors:border-[color:Highlight]"
    : "border-transparent text-muted-foreground group-hover:bg-muted");

/** The selected label is semibold, the others regular (US-QS-32, F-0054); the colour follows the same choice. */
export const stackedLabel = (active: boolean) =>
  active ? "font-semibold text-foreground" : "font-normal text-muted-foreground";

/** How the product is shown to users (US-QS-14). Identifiers, repository and docs keep "PflanzenDex". */
export const DISPLAY_NAME = "PflanzenDéx";

/** The display name is not imported from core: the root barrel of core would add about 5 kB gzip to the initial bundle (DS-08). */
const PRODUCT = DISPLAY_NAME;
/** "Name – PflanzenDéx", or the product alone without a name (US-QS-09, WCAG 2.4.2). Lives here so the start does not load the navigation chunk (DS-08). */
export const pageTitle = (view?: string) => (view ? `${view} – ${PRODUCT}` : PRODUCT);

/**
 * The destinations whose page heading is the name of their entry at every width (measured 2026-11-02, issue 1097); "Konto"
 * is not one: from 1024 px it opens "Einstellungen" with its own heading. The names equal the entries' labels in navigation.tsx
 * (a test keeps them equal). Lives here, not in navigation.tsx, so the start does not load the navigation chunk (DS-08).
 */
const HEADINGS = new Map<string, string>([
  ["/today", ui("item.today")],
  ["/collection", ui("item.collection")],
  ["/discover", ui("item.discover")],
  ["/friends", ui("item.friends")],
]);

/** The heading of a destination while its page loads; `null` for any other address, whose page names itself. */
export const destinationHeading = (pathname: string): string | null =>
  HEADINGS.get(pathname) ?? null;

/** Where every brand link leads: "Heute", the home screen (US-QS-16); equals `PATHS.today`. */
export const BRAND_HREF = "/today";

/**
 * The classes of the shell's bars and of their rows (issue 2230): the top bar, the bottom bar, the row of a page's title in
 * the bar (`barRow`, `barTitle`) and in the content (`contentRow`) and the words under the icons (`barWords`).
 * The shell and the start frame use these strings, so the start draws the bars at the height the page's bars have.
 * The top bar stands below `lg`, as the bottom bar does (US-QS-32). */
export const topBar =
  "top-0 z-40 flex items-center gap-4 border-b border-border bg-card px-4 pt-[env(safe-area-inset-top)] tall-window:sticky lg:hidden " +
  // While a large title shows under the bar (`data-large="true"` on the bar title), the bar is the page itself: no hairline, no
  // card fill; the hairline and the fill come when the title moves into the bar (SG-HEAD-01).
  "has-[[data-bar-title][data-large=true]]:border-transparent has-[[data-bar-title][data-large=true]]:bg-background";
/**
 * The bottom bar stands below `lg` (1024 px, US-QS-32); from `lg` the sidebar takes over, with no rail between. Its spacings
 * are px, not rem: at a larger text they stay, so the five slots keep their room for the labels (issue 2249, SG-NAV-07).
 */
export const bottomBar =
  "inset-x-0 bottom-0 z-40 flex items-stretch gap-[2px] border-t border-border bg-card px-[4px] pb-[env(safe-area-inset-bottom)] tall-window:fixed lg:hidden";
export const barRow = "flex min-h-[44px] w-full min-w-0 flex-wrap items-center gap-2";
/** The title in the bar: Headline, 17 px semibold (SG-TYPE-02). */
export const barTitle = "min-w-0 flex-1 break-words text-base font-semibold";
export const contentRow = "flex min-w-0 flex-wrap items-center gap-2";
/** From `lg` (no top bar) the head of a page stays on top (SG-LIST-02); `z-20`: above the sticky group headings (`z-10`), so its menus show. */
export const stickyHead = "lg:sticky lg:top-0 lg:z-20 lg:bg-background";
/**
 * The words under an icon (SG-NAV-07, issue 2245): whole words that wrap at spaces to at most two lines and never break
 * inside a word (`hyphens-manual` and the default break, no syllables). A word wider than its slot shrinks: the font size is
 * at most the text-xs size and at most the slot's width (`barSlot`, 100cqi) over the characters of the longest word of the bar
 * (`--bar-word`, `barWordsStyle`, set on the bar) times 0.66 em, so the five equally wide slots share one size (issue 2806).
 * That is the widest average glyph that was measured (2026-12-04, issue 2778): 0.603
 * em for "Sammlung" in Figtree semibold, which is the selected look, and 0.643 em in the system font (`system-ui`, macOS) a browser shows
 * until the web font is there; at 0.61 em "Sammlung" was cut to "Sammlu…" at 360 px and 200 % text in that font. A bar whose longest word fits
 * keeps its size. `overflow-hidden text-ellipsis` is the last safety net. The size never goes below 12 px, the size at 100 % text:
 * there "Entdecken" is up to 60 px wide (semibold, 59 px regular, with glyph advances in whole pixels as on Linux, issue 3177),
 * which fits the 60.8 px slot of a 320 px bar.
 */
export const barWords =
  "block max-w-full overflow-hidden text-center text-ellipsis hyphens-manual [font-size:max(12px,min(var(--text-xs),calc(100cqi/(var(--bar-word)*0.66))))]";
/**
 * The slots of the bottom bar and of the start frame's bar are size containers, so their words size by the slot, and they
 * have no side room (issue 3177): at 320 px, 1 px at each side left 58.8 of the 60.8 px, too few for "Entdecken".
 * `px-0` stays written out, or the `px-0.5` of `stackedItem` comes back.
 */
export const barSlot = "[container-type:inline-size] px-0";
const words = (label: string) => label.split(/\s+/).map((word) => [...word].length);
/** The custom property `barWords` sizes by, set once on the bar: the characters of the longest word of all its labels (issue 2806). */
export const barWordsStyle = (labels: readonly string[]): CSSProperties =>
  ({ "--bar-word": Math.max(1, ...labels.flatMap(words)) }) as CSSProperties;

/**
 * The five tabs of the bottom bar, in their order (SG-NAV-01): the labels the start frame draws before the shell loads. No tab
 * moves or hides, so every keeper's bar is this list; a test keeps it equal to the labels of `navItems`
 * (`navigation/navigation.tsx`).
 */
export const DEFAULT_BAR_SLOTS: readonly string[] = [
  ui("item.today"),
  ui("item.collection"),
  ui("item.discover"),
  ui("item.friends"),
  ui("item.account"),
];

/** The Betreiber page: its name in the top bar and its address (equals `PATHS.operator`, as `BRAND_HREF` equals `PATHS.today`). */
export const OPERATOR_HEADING = ui("item.operator");
export const OPERATOR_ADDRESS = "/operator";
/** The addresses of "Entdecken" and "Freunde" (equal `PATHS.discover` and `PATHS.friends`): the start frame keys its body on them (issue 2243). */
export const DISCOVER_ADDRESS = "/discover";
export const FRIENDS_ADDRESS = "/friends";
/**
 * The per-device copy of the mode of "Entdecken" (DS-10, SG-NAV-03): the address always wins. The key lives here, in the light
 * module the start frame reads, so the start does not load the link of the navigation (issue 2243).
 */
export const DISCOVER_VIEW_KEY = "pflanzendex.discover-view";

/** The address of "Konto" (equals `PATHS.account`) and its title: below 1024 px its index is a start page (SG-HEAD-01). */
export const ACCOUNT_ADDRESS = "/account";

/**
 * The title of the start page of a tab at an address, else `null` (US-QS-32): the four destinations ("Heute" for the root too) and
 * "Konto" while the window is `narrow` (below 1024 px; from 1024 px "Konto" opens a section beside its index). `startTitleOf` and
 * `isTabStart` both read it, so a title and its large look never disagree.
 */
const tabStartTitle = (pathname: string, narrow: boolean): string | null =>
  narrow && pathname === ACCOUNT_ADDRESS
    ? ui("item.account")
    : destinationHeading(pathname === "/" ? BRAND_HREF : pathname);

/** The title the start frame and the skeleton show for an address (issue 2230): a start page's title and "Betreiber", else `null`. */
export const startTitleOf = (pathname: string, narrow = false): string | null =>
  pathname === OPERATOR_ADDRESS ? OPERATOR_HEADING : tabStartTitle(pathname, narrow);

/** Whether an address is the start page of a tab, whose title is the large title (US-QS-32, SG-HEAD-01). */
export const isTabStart = (pathname: string, narrow = false): boolean =>
  tabStartTitle(pathname, narrow) !== null;

/** The title of a page's row in the content (SG-HEAD-01): the minimum width of the title, without a way back or an action. */
export const contentTitle = "min-w-20 flex-1 [overflow-wrap:anywhere]";
/**
 * The large title of the start page of a tab (SG-HEAD-01, SG-TYPE-01, SG-TYPE-02): Large Title, 34 px bold, the one place of
 * the weight 700. It stands in the content under the top bar and moves into the bar when the content scrolls.
 */
export const largeTitleText = "text-large-title font-bold";
/** The large title as the row of a header lays it out: the minimum width of any title, and room to wrap beside an action. */
export const largeTitle = `${largeTitleText} min-w-20 flex-1 [overflow-wrap:anywhere]`;
/** The row of a large title is a size container, so the title can size itself by the column it stands in (`largeTitleStyle`). */
export const largeTitleRow = "[container-type:inline-size]";
/**
 * The size of a large title at a large text size (SG-TYPE-04, WCAG 1.4.4, SG-NAV-07 for the labels of the tab bar): Large Title
 * (2.125 rem, which doubles with the text size), but a word wider than its row would break inside itself ("Sammlun-g"; the
 * hyphenation of a title is manual, SG-TYPE-09), so the size is at most the row's width over the characters of the title's
 * longest word times 0.7 em, and never below Title 2 (1.375 rem). 0.7 em is the widest average glyph of the bold weight with a
 * margin (the labels of the bar measure 0.603 em in Figtree semibold and 0.643 em in the system font, `barWords`); a title that
 * fits keeps Large Title: at 360 px "Entdecken" needs 52 px, a text size of 150 % is the first that shrinks it. A title that is
 * no string takes no size of its own.
 */
export const largeTitleStyle = (title: unknown): CSSProperties | undefined =>
  typeof title === "string"
    ? {
        fontSize: `min(var(--text-large-title), max(var(--text-xl), calc(100cqi / ${Math.max(1, ...title.split(/\s+/).map((word) => [...word].length))} / 0.7)))`,
      }
    : undefined;
