// The kept sign-in of this device is renewed when the app opens (US-ACC-01, issue 3343). A token that ran out while the app was
// closed is renewed with the refresh token kept with it, through the shared renewal (renewal.ts), so the keeper stays signed
// in after an update or a restart. Only a refusal of the sign-in service ends the kept sign-in; any other failure keeps it and
// its data, and the app opens with the kept account (US-QS-30, P-04).
import type { User, UserManager } from "oidc-client-ts";
import { isOnline } from "../../shared/platform/browser/network";
import { isDemoUser } from "../api/demo-api";
import { endsSession, isSignInReturn } from "../api/renewal";
import { failureOf } from "./session-failure";
import type { State } from "./session";

/** What the start takes from the renewal: the renewed user, or the state the start shows instead. */
export type Opened = { user?: User; state?: State };

const unanswered = async (retrying: boolean): Promise<Opened> => ({
  state: { kind: "error", ...(await failureOf(new TypeError(), retrying)) },
});

/**
 * Renews the kept sign-in when its token ran out and the start has no user. A demo session is never renewed here (it ends
 * with its token, US-ACC-07), nor is a kept sign-in without refresh token (nothing to renew it with), nor a return of the
 * sign-in service (that return decides). A refused renewal removes the kept sign-in, but only when it still carries the refused
 * refresh token: another tab may have stored a new one meanwhile (P-04, issue 2274). A renewal without an answer keeps it.
 */
export async function renewOnOpen(
  mgr: UserManager,
  user: User | undefined,
  retrying: boolean,
): Promise<Opened> {
  if (user) return { user };
  const kept = await mgr.getUser();
  if (!kept?.expired || !kept.refresh_token || isDemoUser(kept) || isSignInReturn()) return {};
  if (!isOnline()) return unanswered(retrying);
  try {
    const renewed = await mgr.signinSilent();
    if (renewed) return { user: renewed };
    // No renewed user and none kept any more: another tab signed out meanwhile, so the start is the welcome (issue 3343).
    return (await mgr.getUser()) ? unanswered(retrying) : {};
  } catch (error) {
    if (!endsSession(error)) return unanswered(retrying);
    if ((await mgr.getUser())?.refresh_token === kept.refresh_token) await mgr.removeUser();
    return {};
  }
}
