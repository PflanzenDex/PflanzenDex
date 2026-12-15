import { readStored, removeStored, writeStored } from "@/shared/platform/browser/storage";

/** The per-device key of the place the keeper left (DS-10). One record: the last place of the one account that is signed in. */
export const PLACE_KEY = "pflanzendex.last-place";

/**
 * How long after the keeper left a start still restores the place (SG-SYS-02, US-QS-32): after more than 8 hours the day
 * starts at "Heute". The value is the one the style guide names.
 */
export const RESTORE_WITHIN_MS = 8 * 60 * 60 * 1000;

/** What is stored: whose place it is, where it is, and when the keeper was last there. No name, no id of an object but the address. */
type Place = { account: string; address: string; at: number };

/** An address of this app: a path from the root, never a `//host` that a browser takes for another site. */
const isOwnAddress = (value: string): boolean => value.startsWith("/") && !value.startsWith("//");

function read(): Place | undefined {
  const raw = readStored(PLACE_KEY);
  if (raw === undefined) return undefined;
  try {
    const value = JSON.parse(raw) as Partial<Place> | null;
    if (
      typeof value?.account === "string" &&
      typeof value.address === "string" &&
      typeof value.at === "number" &&
      isOwnAddress(value.address)
    )
      return { account: value.account, address: value.address, at: value.at };
  } catch {
    // A damaged record is no place: the app opens "Heute".
  }
  return undefined;
}

/** Stores the place of `account` as of `now` (milliseconds). The clock is passed in, so a test never waits (US-QS-32). */
export function rememberPlace(account: string, address: string, now: number): void {
  const place: Place = { account, address, at: now };
  writeStored(PLACE_KEY, JSON.stringify(place));
}

/**
 * Moves the time of the stored place to `now`, only while one is stored. The keeper leaving the app moves the time; a place
 * that the sign-out removed must not come back when the page unloads right after it (SG-SYS-02: nothing stays on the device).
 */
export function refreshPlace(account: string, address: string, now: number): void {
  if (read()) rememberPlace(account, address, now);
}

/**
 * The address a start restores for `account` at `now`: the stored one when it is of this account and the keeper left it not
 * more than `RESTORE_WITHIN_MS` ago. Anything else (first start, another account, a long break, a clock that was set back)
 * has no place, so the app opens "Heute" (SG-SYS-02).
 */
export function storedPlace(account: string, now: number): string | undefined {
  const place = read();
  if (!place || place.account !== account) return undefined;
  const age = now - place.at;
  return age >= 0 && age <= RESTORE_WITHIN_MS ? place.address : undefined;
}

/** Removes the place: the sign-out and the end of a session (SG-SYS-02: nothing of the keeper stays on the device), and a place that is gone. */
export function forgetPlace(): void {
  removeStored(PLACE_KEY);
}
