import type { Dispatch, SetStateAction } from "react";
import type { UserManager } from "oidc-client-ts";
import { forgetRepeatKeys } from "../../shared/data";
import { detachFriendCode } from "@/shared/platform/browser/friend-link";
import { forgetDeckPositions } from "@/shared/platform/browser/deck-position";
import { forgetRecentSearches } from "@/shared/platform/browser/recent-searches/forget-recent-searches";
import { forgetRestockLines } from "@/shared/platform/browser/restock-lines/restock-lines";
import { forgetPlace } from "@/shared/platform/routing/place-memory/place-store";
import { here, hereState } from "../api/sign-in-client";
import { startDetour, startSignIn } from "../api/sign-in-history";
import { takeDrop, whenLeft } from "@/shared/platform/outbox/leaving";
import { demoActions, endDemoIfKept } from "./session-demo";
import { LIVE, MARKER, REGISTER, SILENT_TRIED } from "./session-keys";
import { everywhereSignOutAction } from "./session-everywhere";
import { withError } from "./session-state";
import { texts } from "../../shared/lib/text-rules/texts";
import table from "../views/views.de.json";
import type { State } from "./session";

export { LIVE, MARKER, REGISTER, SILENT_TRIED } from "./session-keys";

const t = texts(table);

/** Deletes what the app kept on the device to work without a network (US-QS-30). */
export const forgetKept = () =>
  import("./session-kept").then(
    (k) => k.forget(),
    () => undefined,
  );

// Once per tab, never after an explicit sign-out and never while the address still carries a result of the detour.
export function shouldTrySilently(): boolean {
  const q = new URLSearchParams(window.location.search);
  if (q.has("code") || q.has("error")) return false;
  return !window.sessionStorage.getItem(MARKER) && !window.sessionStorage.getItem(SILENT_TRIED);
}

// Ends the session at the sign-in service; `then` says what the return does (registerReturn and switchReturn in session.ts).
export async function endSession(
  mgr: UserManager,
  then?: "after_logout" | "after_switch",
  drop?: () => void,
): Promise<void> {
  // Sign-out and account switch end the session: the repeat-guard keys (US-QS-03), the place of the next start (SG-SYS-02),
  // the cards kept for the suggestion stack (US-ENT-01), the recent searches (US-ENT-13) and the lines of the restock card
  // (US-WUN-02) go; the next keeper of this device starts at the first card.
  forgetRepeatKeys();
  forgetPlace();
  forgetDeckPositions();
  forgetRecentSearches();
  forgetRestockLines();
  // A sign-out ends what the browser session kept of an invitation link, and a sign-out that fails gives it back; a detour to
  // a sign-in form keeps it (US-SOZ-01 IL-7, IL-8).
  const restore = then ? undefined : detachFriendCode();
  // On the way to a sign-in form nobody signed out: the marker would stay in the tab and show "Du bist abgemeldet.".
  window.sessionStorage.setItem(then ? REGISTER : MARKER, then ?? "1");
  // A plain sign-out clears the intent of a detour that was left (Konto wechseln, then Back): its return reads none (issue 3246).
  if (!then) window.sessionStorage.removeItem(REGISTER);
  // The session ends here, so this tab no longer knows of a live one.
  window.sessionStorage.removeItem(LIVE);
  // Deleted before the app is left: after the redirect nothing runs (US-QS-30).
  await forgetKept();
  // What the sign-out dialog named goes only once this has happened (US-QS-30).
  await whenLeft(async () => {
    // A demo session has no sign-in at the sign-in service (US-ACC-07): its stored sign-in goes, and the page starts again.
    if (await endDemoIfKept(mgr)) return;
    // "Konto wechseln" leaves one entry under the address, as a sign-in does (issue 3245): the logout replaces it, so one
    // press of Back after the return never reaches the logout or the sign-in form of the other account.
    if (then === "after_switch")
      return startDetour(mgr, () => mgr.signoutRedirect({ redirectMethod: "replace" }));
    return mgr.signoutRedirect().catch((error: unknown) => {
      restore?.();
      throw error;
    });
  }, drop);
}

// "Konto wechseln" ends the session first, and its return opens the sign-in form for the other account (owner decision
// 2026-11-14). The silent flag is set first, so that return never attempts silently, as for "Konto anlegen".
function endForSwitch(mgr: UserManager): Promise<void> {
  window.sessionStorage.setItem(SILENT_TRIED, "1");
  return endSession(mgr, "after_switch");
}

export function sessionActions(
  manager: Promise<UserManager>,
  setState: Dispatch<SetStateAction<State>>,
  api: string,
) {
  let detourRunning = false;
  // A press that starts a detour (US-ACC-01) restores the keys it may change when it fails and says so there.
  // A press during a detour is ignored. Released on success too: a back/forward return resolves the redirect (`pageshow`).
  const press = (keys: string[], failed: string, detour: (mgr: UserManager) => Promise<void>) => {
    if (detourRunning) return;
    detourRunning = true;
    const before = keys.map((key) => [key, window.sessionStorage.getItem(key)] as const);
    setState((z) => withError(z, undefined));
    void manager
      .then(detour)
      .catch(() => {
        for (const [key, value] of before)
          if (value === null) window.sessionStorage.removeItem(key);
          else window.sessionStorage.setItem(key, value);
        setState((z) => withError(z, failed));
      })
      .finally(() => (detourRunning = false));
  };
  return {
    // The intent of a detour that was left (Konto wechseln, then Back on its logout page) goes too: its return must be a plain
    // sign-in, not a detour step or a silent check that ends the session (issue 3246, security review).
    signIn: () =>
      press([MARKER, REGISTER], t("signIn.failed"), (mgr) => {
        window.sessionStorage.removeItem(MARKER);
        window.sessionStorage.removeItem(REGISTER);
        return startSignIn(mgr, { redirect_uri: here(), state: hereState() });
      }),
    // "Konto anlegen": a silent check first (prompt=none), registerReturn continues (Keycloak refuses at the end). The check
    // replaces the entry that startDetour leaves (issue 3245), so the return of the registration goes back past the check.
    register: () =>
      press([MARKER, REGISTER, SILENT_TRIED], t("register.failed"), (mgr) => {
        window.sessionStorage.removeItem(MARKER);
        window.sessionStorage.setItem(REGISTER, "check");
        window.sessionStorage.setItem(SILENT_TRIED, "1");
        return startDetour(mgr, () =>
          mgr.signinRedirect({ prompt: "none", redirectMethod: "replace" }),
        );
      }),
    // "Abmelden" ends the session first: prompt=login does not help while another session lives.
    signOut: () => {
      const drop = takeDrop();
      press([MARKER, LIVE, REGISTER], t("signOut.failed"), (mgr) =>
        endSession(mgr, undefined, drop),
      );
    },
    switchAccount: () =>
      press([MARKER, LIVE, REGISTER, SILENT_TRIED], t("signOut.failed"), endForSwitch),
    ...demoActions(press, api, MARKER),
    everywhereSignOut: everywhereSignOutAction(manager, setState, api),
  };
}
