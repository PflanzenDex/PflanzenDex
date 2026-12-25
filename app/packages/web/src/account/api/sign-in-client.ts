import type { UserManager, User } from "oidc-client-ts";
import { runWithoutEndingStart } from "@/shared/ui/skeleton.delayed";
import { addressFromState, oidcSettings, returnAddress, returnState } from "./account-api";
import { shareSilentSignin } from "./renewal";
import { refuseDemoRenewal } from "./demo-api";
import { stepsBack, takeSignInEntry } from "./sign-in-history";

const env = import.meta.env as Record<string, string | undefined>;

// The sign-in library is about a seventh of the initial JavaScript; it loads as its own chunk, started at once
// (the loading state paints meanwhile) instead of travelling inside the entry chunk (US-QS-07, DS-08).
const library = import("oidc-client-ts");

export async function newManager(): Promise<UserManager> {
  const { UserManager: Manager, WebStorageStateStore } = await library;
  const manager = new Manager({
    ...oidcSettings(env, window.location.origin),
    // The sign-in stays on the device (US-ACC-01); revocable via "sign out on all devices".
    userStore: new WebStorageStateStore({ store: window.localStorage }),
  });
  // The renewal runs once for all tabs and installed apps of the origin, not once per tab (issue 2274, renewal.ts).
  manager.signinSilent = refuseDemoRenewal(manager, shareSilentSignin(manager));
  return manager;
}

/** The key prefix under which the sign-in library keeps a signed-in user in `localStorage` (oidc-client-ts). */
const USER_KEY_PREFIX = "oidc.user:";

/** A kept user whose token has not run out (the library's own test: `expires_at` in seconds); unreadable counts as no. */
function liveUser(raw: string | null): boolean {
  try {
    const user = JSON.parse(raw ?? "null") as { expires_at?: unknown } | null;
    return typeof user?.expires_at === "number" && user.expires_at * 1000 > Date.now();
  } catch {
    return false;
  }
}

/**
 * Whether this device likely opens signed in (SG-STATE-02, issue 1876): a kept user whose token has not run out, or the
 * address is the return of a sign-in (`code` and `state`, as `processReturn` reads it). Read before the library has
 * loaded, so the start shows the signed-in frame from its first paint; it is a guess for the loading picture only, the
 * session check decides. Unreadable storage counts as no.
 */
export function likelySignedIn(): boolean {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.has("code") && q.has("state")) return true;
    const store = window.localStorage;
    return Object.keys(store).some(
      (key) => key.startsWith(USER_KEY_PREFIX) && liveUser(store.getItem(key)),
    );
  } catch {
    return false;
  }
}

/**
 * The account (`sub`) of the sign-in kept on this device, read at once for a page restored from the back/forward cache
 * (issue 3246). It follows the rule of signedInSub in shared/data/write-action/tab-account (the one kept sign-in names one
 * account; no kept sign-in, two accounts, an unreadable user or unreadable storage name none). That module is not imported
 * here, so the entry chunk does not load it.
 */
export function keptSub(): string | undefined {
  try {
    const store = window.localStorage;
    const subs = new Set(
      Object.keys(store)
        .filter((key) => key.startsWith(USER_KEY_PREFIX))
        .map(
          (key) =>
            (JSON.parse(store.getItem(key) ?? "null") as { profile?: { sub?: unknown } } | null)
              ?.profile?.sub,
        ),
    );
    const [sub] = subs;
    return subs.size === 1 && typeof sub === "string" ? sub : undefined;
  } catch {
    return undefined;
  }
}

// The address this page is at, as the sign-in returns to it (US-BES-17, #1619): the bare path, which is the redirect URI.
export const here = (): string => returnAddress(window.location.origin, window.location.pathname);

// The address this page is at with its query (US-BES-17, #1639): it goes along as the sign-in's state, see restoreAddress.
export const hereState = (): string =>
  returnState(window.location.origin, window.location.pathname, window.location.search);

// Puts the address back where the person was, without the sign-in's own parameters (US-BES-17, #1639). Without a usable
// state only the path stays, as before. The router was created at the callback's address and does not see a
// `replaceState`; a `popstate` makes it read the address again, so the layer or form of the query opens and a later
// navigation does not write the sign-in's parameters back (issue 1823). The history entry keeps the router's own state.
// That popstate is no page change of the keeper, so the app start goes on (issue 2244).
function cleanAddress(state: unknown): unknown {
  const address = addressFromState(window.location.origin, state) ?? new URL(here()).pathname;
  const entry: unknown = window.history.state;
  window.history.replaceState(entry, "", address);
  return entry;
}

function restoreAddress(state: unknown): void {
  const entry = cleanAddress(state);
  runWithoutEndingStart(() =>
    window.dispatchEvent(new PopStateEvent("popstate", { state: entry })),
  );
}

// The state of an error response of the sign-in library; anything else carries none.
const stateOf = (e: unknown): unknown =>
  typeof e === "object" && e !== null && "state" in e ? e.state : undefined;

// The redirect back from the sign-in service may be processed only once (React Strict Mode calls effects twice).
let callback: Promise<User | undefined> | null = null;
// The return of a refused check or another error. Only while it is in flight: the address is restored when it ends,
// so Strict Mode's second call waits for the first one instead of asking the library again.
let refusal: Promise<void> | null = null;

function refused(mgr: UserManager, hasState: boolean): Promise<void> {
  if (!hasState) {
    restoreAddress(undefined);
    return Promise.resolve();
  }
  // The library reads the return and throws its error response, which carries the state the sign-in was started with.
  refusal ??= Promise.resolve()
    .then(() => mgr.signinCallback())
    .then(
      (user) => restoreAddress(user?.state),
      (e: unknown) => restoreAddress(stateOf(e)),
    )
    .finally(() => {
      refusal = null;
    });
  return refusal;
}

const currentUser = (mgr: UserManager): Promise<User | undefined> =>
  mgr.getUser().then((u) => (u && !u.expired ? u : undefined));

// The words of oidc-client-ts for a `state` it does not hold (any more): the return was used already, or this browser never
// asked for it. A test against the library holds them.
const UNKNOWN_STATE = "No matching state found in storage";

// Such a return changes nothing: the library's checks of state and code stay as they are. A keeper who is signed in stays
// so, as after a refused `error` return: Back after a sign-in reaches the sign-in service again, which answers with a return
// the library has used up already (issue 3215). Every other failure, and this one without a live sign-in, is the error it
// is (P-10).
function keptSignIn(mgr: UserManager, refused: unknown): Promise<User> {
  if (!(refused instanceof Error) || refused.message !== UNKNOWN_STATE)
    return Promise.reject(refused);
  return currentUser(mgr).then((user) => {
    if (user) return user;
    throw refused;
  });
}

// After a successful return of a sign-in the history goes back to the app's entry (sign-in-history.ts, issue 3215). The page
// that holds the return waits there: the jump replaces it with the app's own entry, which loads again with the kept sign-in,
// so the page never shows the return. Without a usable count the return goes on as before. The return's own entry stays as the
// forward entry, so its address loses the sign-in's code and state before the jump: no code or state stays in the history.
function backToApp(
  entry: number | undefined,
  user: User | undefined,
): User | undefined | Promise<never> {
  const steps = stepsBack(entry, window.history.length);
  if (!user || steps === undefined) return user;
  // No popstate on this path: the page leaves with the jump, and a popstate lets its router act (push an entry) before
  // the jump, which moves the jump off the app's entry (e2e "ends first" on mobil, three runs).
  cleanAddress(user.state);
  window.history.go(-steps);
  return new Promise<never>(() => undefined);
}

// The return that ends a sign-in or a detour reads the count once (issue 3215). A step of a detour (issue 3245) keeps it for the
// return that ends the detour: its steps back would jump over the detour's own pages. Strict Mode's second call shares this.
function signinBack(mgr: UserManager, detour: boolean): Promise<User | undefined> {
  const entry = detour ? undefined : takeSignInEntry();
  return mgr.signinCallback().then((u) => backToApp(entry, u ?? undefined));
}

// `detour`: the load is a step of a detour (session.ts reads the intent before this call).
export function processReturn(mgr: UserManager, detour = false): Promise<User | undefined> {
  const q = new URLSearchParams(window.location.search);
  if (q.has("code") && q.has("state")) {
    callback ??= signinBack(mgr, detour);
    return callback.then(
      (user) => {
        restoreAddress(user?.state);
        return user;
      },
      (e: unknown) => {
        restoreAddress(undefined);
        return keptSignIn(mgr, e);
      },
    );
  }
  if (q.has("error")) return refused(mgr, q.has("state")).then(() => currentUser(mgr));
  return currentUser(mgr);
}
