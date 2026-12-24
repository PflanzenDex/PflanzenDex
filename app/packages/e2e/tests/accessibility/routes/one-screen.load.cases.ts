import type { Shift } from "../../../support/display/one-screen/judge.shift";

// US-QS-32, SG-STATE-02, SG-FEED-05, DS-52 (issue 1932, F-0113, F-0139): the load check. A view opens while its data is still
// held back, on the three emulated phones of the device check, over a slow 4G connection. It shows its skeleton in the final
// shape, a quiet "Lädt …" line after 1 s, and when the data is let through nothing moves: the layout shift of the whole load is
// 0. It extends the one-screen project (the register, the sign-in, the shift probe of the layout-shift check, DS-52) with the
// phones and the slow line of the device check; the pure self-tests need no browser. Registered from one-screen.checks.ts.

/**
 * Slow 4G, the values of Lighthouse (the connection of the load check, owner decision 2026-12-15): 150 ms round trip,
 * 1.6 Mbit/s down, 750 kbit/s up, in bytes per second as the DevTools protocol takes them.
 */
export const SLOW_4G = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
} as const;

/** The delay of a part that loads in a page (DS-57); a sheet or a pushed page that the keeper opened shows its skeleton before it. */
export const SKELETON_DELAY_MS = 200;

/** The wait after which a quiet "Lädt …" line stays in place of the skeleton's first line (owner decision 2026-12-15). */
export const LOADING_LINE_MS = 1000;

/** One view of the load check: the screen of the register, and the reads that the test holds back while it looks. */
export interface LoadCase {
  /** The register id of the screen that the load opens. */
  screen: string;
  /** The GET paths of the view's own data: held until the test lets them through. Every other read answers at once. */
  held: RegExp;
  /** The view opens by the last step of the register entry (a pushed page) and not by its address. */
  byStep?: boolean;
  /**
   * The view is a destination page ("Heute"), not a sheet or a pushed page: US-QS-32 names the quiet "Lädt …" line for those two,
   * so this case does not ask for it. Its skeleton and its layout shift of 0 are checked as for every other view.
   */
  noLine?: boolean;
  /**
   * The view stands in its final shape at once and only values fill in (issue 3109): no skeleton and no quiet line are asked
   * for. Every element that `blocks` selects keeps its place and height from the held state to the loaded one, and the held
   * state already shows the `labels`.
   */
  inPlace?: { blocks: string; labels: readonly string[] };
  /** What the held read answers instead of the server's body: data that the demo seed does not record. */
  answer?: (body: object) => object;
}

/**
 * The own reads of "Heute" (F-0100): the count of the plants, the hints of the account (asked once the count is in) and the day's
 * tasks. The intro decides between the guide, the empty state and the tasks from the first two, so a keeper sees one final shape.
 */
const HEUTE_READS = /^\/(specimens\/count|onboarding\/hints|today)$/;

/**
 * "Überblick" of a plant: the last watering (US-MON-05) and the repot facts (US-BES-19) are read after the page. All labels
 * stand at once, and no block of the tab moves when the values arrive (issues 3109 and 3124, owner decisions 2026-12-22).
 */
const PLANT_FACTS = {
  held: /^\/specimens\/[^/]+\/(repot-plan|watering)$/,
  byStep: true,
  inPlace: {
    blocks: '[role="tabpanel"] > div > *',
    labels: ["Zuletzt gegossen:", "Zuletzt umgetopft:", "Topf:"],
  },
} as const;

/** A day of the last watering, a repot day and a pot: the demo seed records none of them for this plant. */
const recorded = (body: object): object =>
  "lastWateredOn" in body
    ? { ...body, lastWateredOn: "2026-03-05" }
    : {
        ...body,
        lastRepot: "2026-03-05",
        currentPot: { id: "p1", name: "Terrakotta", diameterCm: 14 },
      };

export const LOAD_CASES: readonly LoadCase[] = [
  { screen: "collection-view-species-sheet-progress", held: /^\/pokedex\/tree$/ },
  { screen: "collection-view-species-sheet-milestones", held: /^\/pokedex\/tree$/ },
  { screen: "collection-view-species-sheet-cards", held: /^\/pokedex\/cards$/ },
  { screen: "collection-view-equipment", held: /^\/equipment(\/|$)/ },
  { screen: "collection-view-wishlist", held: /^\/wishes\// },
  { screen: "collection-plant-notes", held: /^\/specimens\/[^/]+$/, byStep: true },
  { screen: "today-new-keeper", held: HEUTE_READS, noLine: true },
  { screen: "today-hint", held: HEUTE_READS, noLine: true },
  { screen: "collection-plant-layer", ...PLANT_FACTS, answer: recorded },
  { screen: "collection-plant-layer-hint", ...PLANT_FACTS },
];

/** The sum of the layout shifts that no input caused: the load check wants exactly 0, not the rounded score of the session window. */
export function shiftSum(shifts: readonly Shift[]): number {
  return shifts.filter((s) => !s.recent).reduce((sum, s) => sum + s.value, 0);
}

/** A layout shift with the boxes that moved and whether each stands in a dialog (`shiftDetailProbe`); the entry of `Shift` has the same index. */
export interface ShiftDetail {
  t: number;
  value: number;
  recent: boolean;
  sources: { node: string; class: string; inDialog: boolean; from: number[]; to: number[] }[];
}

/**
 * The shifts that belong to the view. A page is the view itself: every shift counts. A sheet opens by its address over a page
 * that still loads, and its lazy panel locks the page behind it when the code arrives (`shared/ui/sheet.tsx`); what moves on that
 * page is the page's own cold load, which the layout-shift check measures. The sheet's load is what moves in its dialog.
 * `detail[i]` describes `shifts[i]`: both probes observe the same entries in the same order.
 */
export function shiftsOfView(
  shifts: readonly Shift[],
  detail: readonly ShiftDetail[],
  sheet: boolean,
): Shift[] {
  if (!sheet) return [...shifts];
  return shifts.filter((_, i) => detail[i]?.sources.some((s) => s.inDialog) ?? false);
}

/** When the skeleton of a view, the box of its quiet line and the line itself first stood in the document, on the page clock (`loadProbe`). */
export interface LoadAt {
  skeleton?: number;
  box?: number;
  line?: number;
}

/** The time from the mount of the line's box to the quiet line in ms, or null while one of them never showed. */
export function lineDelay(at: LoadAt): number | null {
  return at.box === undefined || at.line === undefined ? null : at.line - at.box;
}
