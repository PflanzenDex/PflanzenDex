/** The date of a deletion as the keeper reads it: "21. November 2026" (US-ACC-04). */
export const day = (iso: string): string =>
  new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });

/** The date in numbers, for a row meta that keeps to one line: "21.11.2026" (US-ACC-04, issue 2056). */
export const shortDay = (iso: string): string =>
  new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

/** The grace period of the deletion in days (US-ACC-04); the server holds the same number. */
export const GRACE_DAYS = 7;

/** The day the deletion would happen if it were requested now (Q-153): the alert names it before the keeper confirms. */
export const dueIfRequestedNow = (now: Date = new Date()): string =>
  day(new Date(now.getTime() + GRACE_DAYS * 86_400_000).toISOString());
