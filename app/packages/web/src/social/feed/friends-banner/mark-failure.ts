import { useSyncExternalStore } from "react";

/**
 * The text of the latest failed mark of the news, or `null` (US-SOZ-06, P-10). The mark goes up when the page of the news
 * closes, so the page is gone when it fails: the failure is kept here, outside the page, and the surfaces of the news show it
 * as an alert in the content (SG-FEED-01, US-QS-32): the tile on "Heute", the page "Freunde" and the news themselves. It stays
 * until a later mark works or the keeper closes the alert, so nothing disappears silently.
 */
let failure: string | null = null;
const listeners = new Set<() => void>();

/** Sets the failure text, or clears it with `null`. */
export function setMarkFailure(text: string | null): void {
  if (failure === text) return;
  failure = text;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The text of the failed mark that stands, or `null`. */
export function useMarkFailure(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => failure,
    () => null,
  );
}
