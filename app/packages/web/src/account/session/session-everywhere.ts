import type { Dispatch, SetStateAction } from "react";
import type { User, UserManager } from "oidc-client-ts";
import {
  setProfileTimeZone,
  type ApiError,
  type Response,
  accountKey,
  runRepeat,
  tabRefusal,
} from "../../shared/data";
import { SIGN_OUT_UNREACHABLE, signOutEverywhere } from "../api/account-api";
import { forgetFriendCode } from "@/shared/platform/browser/friend-link";
import { forgetDeckPositions } from "@/shared/platform/browser/deck-position";
import { forgetRecentSearches } from "@/shared/platform/browser/recent-searches/forget-recent-searches";
import { forgetRestockLines } from "@/shared/platform/browser/restock-lines/restock-lines";
import { forgetPlace } from "@/shared/platform/routing/place-memory/place-store";
import { texts } from "../../shared/lib/text-rules/texts";
import { leaving, whenLeft } from "@/shared/platform/outbox/leaving";
import table from "../views/views.de.json";
import type { State } from "./session";
import { LIVE } from "./session-keys";
import { withBusy, withEverywhereError, withError } from "./session-state";

const t = texts(table);

/**
 * Ends the sessions on all devices. The press is held by the registry like any account action (US-QS-03): a lost answer is
 * repeated under its key, and `forgetRepeatKeys` (sign-out) frees it.
 */
async function endEverywhere(api: string, token: string): Promise<Response<unknown>> {
  // A stale tab must not end the sessions of another account (US-QS-07, P-04): refused before the request, the keeper is told.
  const refused = await tabRefusal();
  if (refused) return { ok: false, error: refused };
  return runRepeat(accountKey("sign-out-everywhere"), (key) =>
    signOutEverywhere(api, token, { key }),
  );
}

// The stored sign-in for a sign-out. An expired access token is renewed once, silently, first; a renewal that fails leaves no
// user, which the caller reports as the error of the dialog (US-ACC-01).
export async function signedInUser(mgr: UserManager): Promise<User | null | undefined> {
  const user = await mgr.getUser();
  return user?.expired ? mgr.signinSilent().catch(() => undefined) : user;
}

// What a sign-out at the sign-in service leaves in this tab: the stored sign-in, the live flag (the API ended every session
// there, US-QS-32), the time zone, the place, the cards kept for the suggestion stack, the recent searches, the lines of the
// restock card and the photos. The page goes on, so no picture of the signed-out keeper stays in memory (P-05).
export async function forgetSignIn(mgr: UserManager): Promise<void> {
  await mgr.removeUser();
  window.sessionStorage.removeItem(LIVE);
  setProfileTimeZone(null);
  forgetPlace();
  forgetDeckPositions();
  forgetRecentSearches();
  forgetRestockLines();
  // The photo module is loaded here, not at the start (DS-08); a module never loaded has an empty cache, so a failed import loses nothing.
  void import("../../shared/platform/browser/use-stored-photo").then(
    (m) => m.clearPhotoCache(),
    () => undefined,
  );
}

// The sessions ended everywhere, so this is a real sign-out: the stored sign-in goes and with it the link that the browser
// session kept (US-SOZ-01 IL-8). A failed attempt never gets here and keeps the link.
export async function leaveEverywhere(mgr: UserManager): Promise<void> {
  await forgetSignIn(mgr);
  forgetFriendCode();
}

// The text of a failed sign-out, chosen by code: no answer says the connection is missing, a server text is shown as it is,
// and an answer without text falls back to the generic failure (US-ACC-01, SG-STATE-03).
export function everywhereText(error: ApiError): string {
  if (error.code === SIGN_OUT_UNREACHABLE) return t("everywhere.offline");
  return error.text || t("everywhere.failed");
}

// "Auf allen Geräten abmelden" (US-ACC-01, issue 2065): the API ends every session first. The local sign-in is removed
// only after that succeeded; a failure keeps the dialog open with the text of its code, so the keeper can press again.
export function everywhereSignOutAction(
  manager: Promise<UserManager>,
  setState: Dispatch<SetStateAction<State>>,
  api: string,
) {
  // A press while "Auf allen Geräten abmelden" runs does nothing: the request is sent once (US-ACC-01).
  let everywhereRunning = false;
  // "Auf allen Geräten abmelden" (US-ACC-01, issue 2065): the API ends every session first. The local sign-in is removed
  // only after that succeeded; a failure keeps the dialog open with the text of its code, so the keeper can press again.
  return async () => {
    if (everywhereRunning) return;
    everywhereRunning = true;
    setState((z) => withBusy(withEverywhereError(withError(z, undefined), undefined), true));
    const showError = (text: string) =>
      setState((z) => withBusy(withEverywhereError(z, text), false));
    try {
      const mgr = await manager;
      const user = await signedInUser(mgr);
      // Without a stored sign-in there is no token to end the sessions with; a success here would claim what did not happen.
      if (!user) return showError(t("everywhere.failed"));
      const r = await endEverywhere(api, user.access_token);
      if (!r.ok) return showError(everywhereText(r.error));
      await whenLeft(() => leaveEverywhere(mgr));
      setState({ kind: "signedOut", hint: t("everywhere.done") });
    } catch {
      showError(t("everywhere.failed"));
    } finally {
      // A press that did not get through leaves nothing to drop for a later sign-out (US-QS-30).
      leaving.drop = undefined;
      everywhereRunning = false;
    }
  };
}
