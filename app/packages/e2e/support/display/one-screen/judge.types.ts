// The data of the one-screen gate (US-QS-15, QG-U8, issue 2417): what the browser measures and what the judgement returns. Types
// only: no threshold or rule here (those are in judge.ts).

type SizeKind = "fit" | "cap" | "text200";
export interface Size {
  name: string;
  width: number;
  height: number;
  kind: SizeKind;
}

/** What a failure is about. */
export type Rule =
  | "frame"
  | "sideways"
  | "marker"
  | "pager"
  | "title"
  | "action"
  | "cap"
  | "size" // a floor of judge.size.ts (issue 2431)
  | "layout" // content boxes that lie over one another, or a box shorter than its content (issue 2645)
  | "measured"; // the first screen was not measured: never listed in the baseline (issue 2427)
/** A named failure: its rule and its text. */
export type Found = [Rule, string];

/** The sized boxes of the page (fit.sizes.ts), judged by the floors of judge.size.ts (issue 2431, P-S). */
export interface Sized {
  pictures: { el: string; width: number; height: number }[];
  texts: { el: string; height: number; lineHeight: number }[];
  rows: { el: string; height: number }[];
  names: { el: string; width: number }[];
}

/**
 * A content box of the frame (issue 2645, US-QS-15): one line of text, a picture, a form control or a surface (a box with a background or a border) that is shown (not `aria-hidden`,
 * not `inert`, not clipped away by a region that holds it). `scope` is the nearest box that is out of the flow of the page
 * (a fixed or sticky bar, an absolutely placed box, an open layer), 0 for the flow itself: boxes of different scopes lie over one
 * another by design. The lines of one text node share their `owner`.
 */
export type Content = {
  el: string;
  top: number;
  left: number;
  right: number;
  bottom: number;
  scope: number;
  owner: number;
  /** The owners of the surfaces (a card, a button) that hold it: a box does not intersect what holds it. */
  within: number[];
};
/** A box that is shorter than its content (more to scroll than to see), and no marked `data-scroll-region`; `lowest` is the content box that lies furthest below its bottom edge, `into` the box that follows it and lies in the way of that content. */
export type Short = { el: string; scroll: number; client: number; lowest: string; into: string };
/** What the page shows as boxes of its frame (fit.layout.ts), judged by judge.layout.ts. */
export type Layout = { contents: Content[]; short: Short[] };

/** A vertical scroll region, marked `data-scroll-region` or not. */
export type Scroller = { el: string; marked: boolean; scroll: number; client: number };
/** A sideways scroll region; `marker` is its `data-scroll-x` value, null without one. */
export type Sideways = { el: string; marker: string | null; scroll: number; client: number };
/** A `data-scroll-x` attribute; `value` is "" when it has no value. */
type Marker = { el: string; value: string };
/** A box in the window; `limit` is where the first screen ends there (the window height or a bar over the bottom edge). */
export type Spot = { top: number; bottom: number; limit: number; el: string; bar: string };
export type Layer = { reach: number; el: string };
/** The first screen: title and action at load, the same after the largest region scrolled to its end (null when none does). */
export type First = {
  title: Spot | null;
  action: Spot | null;
  scrolled: { el: string; title: Spot | null; action: Spot | null } | null;
  layer: Layer | null;
};

/** What the page reports about itself at one size (fit.ts, fit.boxes.ts). */
export interface Raw {
  scrollHeight: number;
  innerHeight: number;
  scrollWidth: number;
  innerWidth: number;
  rem: number; // root font size in px; 200 % text doubles it
  scrollers: Scroller[];
  sideways: Sideways[];
  markers: Marker[];
  pagers: string[]; // visible Pagers (`data-pager`), named by their list
  pageEl: string;
  hEl: string;
  first?: First | null;
  sized?: Sized;
  layout?: Layout; // content boxes and short boxes (issue 2645); a raw without it is not judged for them
  paint: {
    left: number;
    right: number;
    clientWidth: number;
    leftEl: string;
    rightEl: string;
  } | null;
}

export interface Result {
  screen: string;
  size: string;
  page: number;
  inner: number;
  pageX: number;
  innerX: number;
  cap: number;
  failures: string[];
  rules: Rule[];
}

export interface BaselineEntry {
  screen: string;
  size: string;
  page: number;
  inner: number;
  pageX?: number;
  innerX?: number;
  cap?: number;
  rules?: Rule[]; // the rules that fail at this size (FR-QG-17)
  issue?: number; // the issue that owns this debt, for an entry added by an owner decision (issue 2431)
}

export interface Baseline {
  maxEntries: number;
  entries: BaselineEntry[];
}
