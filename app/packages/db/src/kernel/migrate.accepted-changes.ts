/** A change of an applied migration file that the owner allowed: the text with checksum `from` became the text with checksum `to`. */
export type AcceptedChange = { name: string; from: string; to: string };

/**
 * Applied migrations are immutable (US-DEV-07); each entry here is one owner decision for a change of comments only. A database
 * that recorded `from` stays valid with the file `to`, and any other text is still refused. The recorded checksum is not
 * rewritten: the previous app version still holds the old file, and a rollback would refuse the database otherwise.
 */
export const ACCEPTED_CHANGES: readonly AcceptedChange[] = [
  // Issue 3388 (owner decision 2026-12-28): two squawk-ignore comments name the rule that squawk has for PostgreSQL 19.
  {
    name: "0040_catalog_merge_target_erasure.sql",
    from: "753121c6b587c918c529606b391dc6ae1b0bb5ec55a067454b214ca644eda512",
    to: "ef066836c612b691eb243166f3f013057cfeac1565a73cbcc54efafca0d57989",
  },
];

/** Throws when an applied file has another text than the recorded one, unless the owner allowed exactly this change. */
export function checkUnchanged(applied: AcceptedChange, accepted: readonly AcceptedChange[]): void {
  const { name, from, to } = applied;
  if (from === to) return;
  if (accepted.some((c) => c.name === name && c.from === from && c.to === to)) return;
  throw new Error(`Migration ${name} was changed after it was applied`);
}
