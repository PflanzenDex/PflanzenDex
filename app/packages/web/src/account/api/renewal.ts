import type { User, UserManager } from "oidc-client-ts";

// The sign-in library renews the access token by itself (automaticSilentRenew): when the token is due, its timer calls
// signinSilent. Every tab and installed app of the origin keeps its own timer, scheduled from the same stored token, so
// they fire together. The realm rotates refresh tokens (each one is accepted once): the first renewal stores a new refresh
// token, the second one presents the used token and is refused with invalid_grant, and that tab ended the session
// (issue 2274). The renewal therefore runs one at a time across the tabs (Web Locks), and a refusal counts as renewed when
// another tab has stored a new token meanwhile. Every other outcome stays as the library gives it, except that the answer
// of a renewal never replaces another sign-in kept here meanwhile (US-QS-30, P-04).

/**
 * Whether this page is processing the return of a sign-in: its address carries `code` and `state` until the return has
 * ended (processReturn, sign-in-client.ts).
 */
export const isSignInReturn = (): boolean => {
  const q = new URLSearchParams(window.location.search);
  return q.has("code") && q.has("state");
};

/**
 * The renewal of a sign-in manager, shared with the other tabs and apps of the origin (issue 2274). The function replaces
 * the manager's signinSilent: the library calls it by name, so the automatic renewal uses it too.
 */
export function shareSilentSignin(mgr: UserManager): UserManager["signinSilent"] {
  const renew = mgr.signinSilent.bind(mgr);
  const ofKeptAccount = keptAccountOnly(mgr);
  return (args) => {
    // Only the plain renewal of the timers (no arguments) may take a token another tab has renewed; a call with arguments
    // asks for a token of its own, so it always reaches the token endpoint (issue 2274).
    const plain = args === undefined || Object.keys(args).length === 0;
    const once = () => renewIfDue(mgr, plain, (sub) => ofKeptAccount(sub, () => renew(args)));
    // Web Locks are shared by the same origin's contexts (tabs, the installed app); without them (jsdom, old browsers)
    // the renewal runs in this tab alone, and the refusal recovery below still covers a second tab.
    const locks = navigator.locks;
    return locks ? locks.request(lockName(mgr), once) : once();
  };
}

// One lock per sign-in (authority and client), so the tabs of this origin queue behind each other.
const lockName = (mgr: UserManager): string =>
  `${mgr.settings.authority}|${mgr.settings.client_id} renew`;

type Renewal = () => Promise<User | null>;

// The account of a user; a kept one without a profile names none.
const subOf = (user: User | null | undefined): string | undefined => user?.profile?.sub;

/**
 * How the renewal of the account `sub` runs: its answer is stored only while that account is still the one kept here. An
 * answer that comes after another account signed in, or after a sign-out, is dropped, and the caller gets what is kept
 * (P-04, US-QS-30). The library stores a renewed user itself (storeUser), so the check sits there.
 */
function keptAccountOnly(mgr: UserManager) {
  const renewing: string[] = [];
  const store = mgr.storeUser;
  mgr.storeUser = async (user) => {
    const sub = subOf(user);
    if (sub !== undefined && renewing.includes(sub) && subOf(await mgr.getUser()) !== sub) return;
    await store.call(mgr, user);
  };
  return async (sub: string | undefined, renew: Renewal): Promise<User | null> => {
    if (sub === undefined) return renew();
    renewing.push(sub);
    try {
      const renewed = await renew();
      // Reading the kept user also sets this tab's timers back to it: the library has set them to the answer.
      const kept = await mgr.getUser();
      if (!renewed || subOf(kept) === subOf(renewed)) return renewed;
      if (!kept) await mgr.events.unload();
      return kept;
    } finally {
      renewing.splice(renewing.indexOf(sub), 1);
    }
  };
}

// The stored token is renewed unless another tab has renewed it already: the library renews within its expiring window
// (accessTokenExpiringNotificationTimeInSeconds, 60 s by default), so a stored token with more left than that is new.
// Reading the user also starts this tab's timers from the stored token again (getUser). Only a plain call may take that
// token (`plain`); the lock and the refusal recovery apply to every call.
async function renewIfDue(
  mgr: UserManager,
  plain: boolean,
  renew: (sub: string | undefined) => Promise<User | null>,
): Promise<User | null> {
  const stored = await mgr.getUser();
  // No renewal while a sign-in returns: that return decides who is signed in here (US-QS-30).
  if (plain && (isSignInReturn() || isFresh(mgr, stored))) return stored;
  try {
    return await renew(subOf(stored));
  } catch (e) {
    // The refusal of a refresh token another tab has used since: the stored user carries the token that tab stored. Only
    // the same keeper counts, because the stored user may belong to another account signed in meanwhile (issue 2274). Any
    // other end stays an end, so a session that really ended still shows the sign-in hint (P-10).
    const renewed = await mgr.getUser();
    if (
      isInvalidGrant(e) &&
      renewed &&
      !renewed.expired &&
      renewed.refresh_token !== stored?.refresh_token &&
      renewed.profile.sub === stored?.profile.sub
    )
      return renewed;
    throw e;
  }
}

const isFresh = (mgr: UserManager, user: User | null): boolean =>
  !!user && (user.expires_in ?? 0) > mgr.settings.accessTokenExpiringNotificationTimeInSeconds;

// The library's error response of a refused request (its class is not imported here, so the sign-in library stays in its
// own chunk; see sign-in-client.ts), by its marker and its OAuth error code.
function isInvalidGrant(e: unknown): boolean {
  return (
    typeof e === "object" &&
    e !== null &&
    "name" in e &&
    e.name === "ErrorResponse" &&
    "error" in e &&
    e.error === "invalid_grant"
  );
}

/** The name of the error that the end of a demo session throws (demo-api.ts, US-ACC-07). */
export const DEMO_END = "DemoSessionEnds";

// The OAuth error codes that refuse the session: the refresh token (invalid_grant) or the client (invalid_client,
// unauthorized_client) is refused (RFC 6749, sections 4.1.2.1 and 5.2). The last four are the codes that the sign-in library
// reads as "no signed-in user" (oidc-client-ts, monitorAnonymousSession) and that a silent sign-in without a session answers
// with (prompt=none, OpenID Connect Core, section 3.1.2.6). Every other code is trouble of the request or the service.
const ENDING_CODES = new Set([
  "invalid_grant",
  "invalid_client",
  "unauthorized_client",
  "login_required",
  "consent_required",
  "interaction_required",
  "account_selection_required",
]);

/**
 * Whether a failed renewal ends the session (US-ACC-01, issue 3343). Only a refusal ends it: an OAuth error answer of the
 * sign-in service whose code is in `ENDING_CODES`, or the end of a demo session. Every other failure keeps the session as it
 * is: no answer, a timeout, a server failure, an error code that is not listed and an answer that is no OAuth answer.
 */
export function endsSession(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { name } = error as { name?: unknown };
  if (name === DEMO_END) return true;
  const { error: code } = error as { error?: unknown };
  return name === "ErrorResponse" && typeof code === "string" && ENDING_CODES.has(code);
}
