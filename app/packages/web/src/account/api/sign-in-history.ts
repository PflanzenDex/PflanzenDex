import type { SigninRedirectArgs, UserManager } from "oidc-client-ts";

// US-ACC-01, issue 3215: one press of Back after a sign-in leaves the app. The sign-in first adds one entry at the app's own
// address and sends the keeper away with `replace`, so the copy turns into the sign-in service's page. After the return the
// history goes back past that page to the app's entry (processReturn in sign-in-client.ts). The count is a number only.

/** Browsers keep about 50 entries and drop the oldest past that: from here on the count no longer finds the app's entry. */
export const HISTORY_CAP = 50;

/** The sessionStorage key of the history count that the sign-in left (a number; no token, code or state). */
export const SIGN_IN_ENTRY_KEY = "pflanzendex.sign_in_entry";

/**
 * Starts a detour to the sign-in service with one entry under the app's address (issue 3215 for the sign-in, issue 3245 for
 * the switch and the registration). The metadata of the service loads first, so an unreachable service leaves no entry
 * behind. The redirect replaces the copy. A redirect that fails takes the entry back and forgets the count, so Back after
 * the failure is as before (the keeper stays where the detour began).
 */
export async function startDetour(mgr: UserManager, redirect: () => Promise<void>): Promise<void> {
  await mgr.metadataService.getMetadata();
  const storage = window.sessionStorage;
  window.history.pushState(window.history.state, "", window.location.href);
  storage.removeItem(SIGN_IN_ENTRY_KEY);
  if (window.history.length < HISTORY_CAP)
    storage.setItem(SIGN_IN_ENTRY_KEY, String(window.history.length));
  try {
    await redirect();
  } catch (error) {
    storage.removeItem(SIGN_IN_ENTRY_KEY);
    window.history.back();
    throw error;
  }
}

/** Starts a sign-in with one entry under the app's address (startDetour): the redirect replaces the copy. */
export function startSignIn(mgr: UserManager, args: SigninRedirectArgs): Promise<void> {
  return startDetour(mgr, () => mgr.signinRedirect({ ...args, redirectMethod: "replace" }));
}

/** The count the sign-in left, read and removed: each load reads it once, so a later load never meets a stale count. */
export function takeSignInEntry(): number | undefined {
  const raw = window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY);
  window.sessionStorage.removeItem(SIGN_IN_ENTRY_KEY);
  const entry = Number(raw);
  return raw !== null && /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(entry) ? entry : undefined;
}

/** Removes a count that a sign-in left and no load has read (a page restored from the back/forward cache). */
export function forgetSignInEntry(): void {
  window.sessionStorage.removeItem(SIGN_IN_ENTRY_KEY);
}

/**
 * The steps back from the return (the last entry, at `length`) to the app's entry. `entry` is the count right after the push:
 * the copy is the entry at `entry`, the app's entry sits at `entry - 1`. Undefined when no step is safe: no count, a count out of
 * range, or a history at the cap.
 */
export function stepsBack(entry: number | undefined, length: number): number | undefined {
  if (entry === undefined || length >= HISTORY_CAP) return undefined;
  const steps = length - entry + 1;
  return steps >= 1 && steps < length ? steps : undefined;
}
