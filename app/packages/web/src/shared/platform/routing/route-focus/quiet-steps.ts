// Steps that the app takes over its own history, which the focus does not follow (issue 2165). A settle steps back over its
// guard entry and pushes the form again: RouteFocus sees both as view changes, but the person has not navigated. The key of
// the entry such a step leaves is listed here. The arrival from a listed key moves no focus and says no title, and it takes
// the key off the list, so a later Forward or Back from that entry moves the focus as any other step does.
const quiet = new Set<string>();

/** The next arrival from the entry `key` moves no focus and says no title (issue 2165). */
export function quietFrom(key: string): void {
  quiet.add(key);
}

/** Whether the arrival from the entry `key` is quiet; the arrival takes the key off the list. */
export function takeQuiet(key: string): boolean {
  return quiet.delete(key);
}

// The entries whose next arrival says no title: the sheet that closes from them has just said its result (issue 2838,
// SG-FEED-04). Unlike a quiet step, the focus moves as on any close.
const muted = new Set<string>();

/** The next arrival from the entry `key` says no title. */
export function muteTitleFrom(key: string): void {
  muted.add(key);
}

/**
 * Whether the arrival at `key` says no title: its words are already said, or the entry it comes from is muted. Every change
 * of entry takes the left one off the list, as the quiet list does, so it silences only the change that follows it.
 */
export function silentTitle(left: string | null, key: string, said: boolean): boolean {
  const taken = left !== null && left !== key && muted.delete(left);
  return said || taken;
}

/**
 * History state of a view change whose result the live region already says, such as the page of a new plant after its save
 * (US-QS-10, SG-FEED-04): the focus still moves to the heading, but no title is said over the words of the save.
 */
export const RESULT_SAID = { resultSaid: true } as const;

/**
 * The arrival is a push, or a replace of the sheet that saved, that brings its own words; a Back or Forward onto the entry
 * says the title again (US-QS-09).
 */
export function saidAlready(state: unknown, type: string): boolean {
  return type !== "POP" && (state as { resultSaid?: boolean } | null)?.resultSaid === true;
}

/**
 * History state of the replace inside a walk back over a guard entry (`walkOverGuard`, issue 2158). That replace is no
 * arrival: the step back after it is the view change, so the focus returns to the control that opened the view, whether
 * the two render apart or as one (issue 1696).
 */
export const WALK_STEP = { walkStep: true } as const;

/** Whether this change is the replace of a walk; a Back or Forward onto the entry it wrote is an arrival like any other. */
export function isWalkStep(state: unknown, type: string): boolean {
  return type === "REPLACE" && (state as { walkStep?: boolean } | null)?.walkStep === true;
}

/**
 * A redirect of the app (`<Navigate replace>`: the root address or an old one) before the person has navigated on this
 * page is the arrival at the first view, not a view change they made (issue 1423): the focus stays where it is.
 */
export function isRedirect(nav: {
  left: string | null;
  type: string;
  moved: boolean;
  navigated: boolean;
}): boolean {
  return nav.left !== null && nav.type === "REPLACE" && !nav.navigated && nav.moved;
}

/**
 * Whether the arrival keeps the focus where it is (`keepFocus` of its entry). A Back from a form, or its close, is a return
 * to the control that opened it: the flag of that entry was for the arrival that made it, such as a page opened beside its
 * list (issue 1696). So is a Back from a page that wished a row of its list (`focusOnBack`, US-QS-34): the entry of that
 * list may carry the flag of a mode switch or of a typed search.
 */
export function keepsFocus(keepFocus: boolean, type: string, returns: boolean): boolean {
  return keepFocus && !(type === "POP" && returns);
}
