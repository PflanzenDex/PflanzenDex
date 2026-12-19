/**
 * How long a Yes can still be taken back (US-TAU-02): the giver sees the request only after this many milliseconds
 * (US-TAU-03). 8 s is a starting value, an assumption of the spec (21-swipe-matching.md, open question on the window).
 */
export const YES_UNDO_WINDOW_MS = 8_000;

/** The instant from which the giver sees a Yes made at `now` (ISO 8601). */
export const yesVisibleFrom = (now: Date): string =>
  new Date(now.getTime() + YES_UNDO_WINDOW_MS).toISOString();
