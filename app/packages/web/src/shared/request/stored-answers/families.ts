import type { QueryKey } from "@tanstack/react-query";

/**
 * What is kept on the device (US-QS-30, owner decision: the keeper's own pages): the query keys that begin with one of
 * these parts, each with the number of the shape of its answers. A key that is not listed is never stored, so what other
 * keepers share, swaps, discovery, the AI area, account deletion and operator data stay off the device (P-05).
 *
 * Raise the number of a family when the type of one of its stored answers changes: the app then drops the older copies of
 * that family only, and keeps the rest over an update. `answer-shapes.test.ts` fails until the number is raised.
 */
export const STORED: Readonly<Record<string, number>> = {
  collection: 1,
  "specimen-notes": 1,
  label: 1,
  labels: 1,
  care: 1,
  "monitoring/watering": 1,
  "monitoring/inbox": 1,
  "monitoring/settings": 1,
  "monitoring/reminder-settings": 1,
  "monitoring/fertilizing": 1,
  wishlist: 1,
  equipment: 1,
  light: 1,
  pokedex: 1,
  achievements: 1,
  today: 1,
  "onboarding/hints": 1,
  "onboarding/unlocks": 1,
  "onboarding/style": 1,
  "onboarding/kept/equipment": 1,
  "onboarding/kept/wishlist": 1,
  "account/profile": 1,
  "catalog/species": 1,
};

/** The shape number of the account record, which the start without a network reads. */
export const ACCOUNT_SHAPE = 1;

/**
 * A read for a notice of a moment, inside a family that is stored. It draws nothing on most pages: kept, it would put the
 * day of a stored copy above a page that shows none.
 */
const MOMENTARY = "achievements/news";

/** The entry of `STORED` that covers `key`, or `undefined` for a key that is not stored. */
export function familyOf(key: QueryKey): string | undefined {
  if (key.join("/") === MOMENTARY) return undefined;
  for (let parts = 1; parts <= 3; parts++) {
    const name = key.slice(0, parts).join("/");
    if (Object.hasOwn(STORED, name)) return name;
  }
  return undefined;
}

export function shapeOf(key: QueryKey): number | undefined {
  const family = familyOf(key);
  return family === undefined ? undefined : STORED[family];
}
