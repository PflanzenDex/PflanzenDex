// The facts of the navigation check (US-QS-32, issue 2748): what a page and its moves look like to the keeper. Plain data that the
// browser side (facts.page.ts, facts.moves.ts) collects and the judge (judge.ts) decides on, so the judge needs no browser.
// Types only.

/** One visible slot of the bottom bar: a destination link, or the "Mehr" button of its drawer. */
export interface Slot {
  name: string;
  /** `A` for a destination, `BUTTON` for "Mehr". */
  tag: "A" | "BUTTON";
  /** `aria-current="page"` (a link of the bar), or the accent pill of "Mehr" that holds the current destination. */
  current: boolean;
}

/** One open dialog or sheet (`role=dialog` or `role=alertdialog`). */
export interface DialogFacts {
  role: string;
  title: string;
  /** The names of its visible buttons, and of the controls that look like a way back ("Zurück zu …"). */
  buttons: string[];
  back: string[];
  /** The names of the buttons in its bar (a form bar or a pinned action). */
  bar: string[];
  /** The text of the dialog without its title and the names of its buttons, in characters. */
  body: number;
}

/** The back chevron of a page: its accessible name, and its target when it is a link. */
export interface BackControl {
  label: string;
  href: string | null;
}

/** What the keeper sees of one page at one moment. `address` is path and query, as `location` gives them. */
export interface PageFacts {
  address: string;
  slots: Slot[];
  heading: string | null;
  back: BackControl | null;
  dialogs: DialogFacts[];
  /** The notice of the frame to an address that names no layer (`[data-sheet-notice]`) is on screen. */
  notice: boolean;
  /** The visible text of the main region without its heading, and how many controls it holds. */
  text: string;
  controls: number;
}

/**
 * Where the ways out of a page land (SG-NAV-05, Q-46). An address, or `null` when the way was not tried: the page has no
 * back control, or the parent has no link or opener to it (a way that was not tried is never a failure).
 */
export interface Moves {
  /** The back chevron of a freshly opened page, clicked. */
  chevron: string | null;
  /** Back of the browser after the page was opened from its parent inside the app. */
  back: string | null;
  /** Back of the browser after the page was opened from its parent and reloaded. */
  reload: string | null;
  /** The name of the chevron, read before it was clicked. */
  label: string | null;
  /** The heading of the page the chevron landed on: the title that the chevron's name must carry. */
  parentTitle: string | null;
  /** Escape on an open sheet: where it lands and how many dialogs stay open. */
  escape: { address: string; open: number } | null;
}

/** Everything the judge reads for one screen. */
export interface ScreenFacts {
  page: PageFacts;
  moves: Moves;
}
