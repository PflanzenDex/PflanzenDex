import { removeStored } from "../storage";

/** One list of recent catalog searches for each account on this device (US-ENT-13, P-04). */
const RECENT_SEARCHES_KEY = "pflanzendex.recent-searches";

export const recentSearchesKey = (account: string) => `${RECENT_SEARCHES_KEY}.${account}`;

/** An accepted account deletion drops the list of that account (US-ENT-13, US-ACC-04). */
export const forgetRecentSearchesOf = (account: string): void => {
  removeStored(recentSearchesKey(account));
};

/**
 * A sign-out drops the lists on this device (US-ENT-13). This module stays apart from the list itself: sign-out is part
 * of the first load, the list is not.
 */
export function forgetRecentSearches(): void {
  const prefix = `${RECENT_SEARCHES_KEY}.`;
  try {
    const store = window.localStorage;
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
    for (const key of keys) if (key?.startsWith(prefix)) removeStored(key);
  } catch {
    // A device whose storage throws kept nothing: there is nothing to drop.
  }
}
