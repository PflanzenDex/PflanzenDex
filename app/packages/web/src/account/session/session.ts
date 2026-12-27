import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User, UserManager } from "oidc-client-ts";
import { setProfileTimeZone, tabAccount } from "../../shared/data";
import { isOnline } from "../../shared/platform/browser/network";
import { apiUrl, getAccount, type Account } from "../api/account-api";
import { here, hereState, newManager, processReturn } from "../api/sign-in-client";
import { forgetSignInEntry } from "../api/sign-in-history";
import { expiredDemo } from "./session-demo";
import { accessToken, retryWhenBack, watchSessionEnd } from "./session-watch";
import { renewOnOpen } from "./session-renew";
import { failureOf } from "./session-failure";
import { restoredPage } from "./session-restored";
import { registerReturn, signedOutState, switchReturn } from "./session-returns";
import { texts } from "../../shared/lib/text-rules/texts";
import table from "../views/views.de.json";
import {
  LIVE,
  REGISTER,
  SILENT_TRIED,
  forgetKept,
  sessionActions,
  shouldTrySilently,
} from "./session-actions";
import { NETWORK_DOWN } from "@/shared/request/query-client";

export type State =
  | { kind: "loading" }
  /** canSwitch: this tab knows of a live session at the sign-in service, so "Konto wechseln" shows (US-QS-32). */
  | { kind: "signedOut"; hint?: string; error?: string | undefined; canSwitch?: boolean }
  /** Signed in at the sign-in service, but registration needs an invitation code (US-ACC-05). */
  | { kind: "invitationNeeded"; error?: string | undefined }
  /** `everywhereBusy`: "Auf allen Geräten abmelden" runs; its control shows busy and a second press does nothing (US-ACC-01).
   * `everywhereError`: its failure, with the retry that repeats it (US-QS-32). */
  | {
      kind: "signedIn";
      account: Account;
      error?: string | undefined;
      everywhereError?: string | undefined;
      everywhereBusy?: boolean;
    }
  /** `code` and `text` of a failed account load (US-QS-32); reloadPage: the sign-in library did not load (US-ACC-01). */
  | { kind: "error"; text: string; reloadPage?: boolean; code?: string };

const env = import.meta.env as Record<string, string | undefined>;
const t = texts(table);

// The error answers of a sign-in return that say the sign-in service holds a session for this browser, but needs an
// interaction first (US-QS-32). `login_required` says there is none and is not among them.
const LIVE_ERRORS = ["interaction_required", "consent_required", "account_selection_required"];

// The one silent attempt of the tab (US-ACC-01). The redirect leaves the page, so the state stays loading; when the
// sign-in service cannot be reached, the welcome page says so. The attempt stays used up (SILENT_TRIED), so no retry follows.
async function silentAttempt(mgr: UserManager): Promise<State> {
  // Its return ends no detour, so a count that an abandoned detour left must not reach it (sign-in-history.ts).
  forgetSignInEntry();
  try {
    // The check returns to this address, so a scanned label survives the refused check (US-BES-17, #1619), with its query (#1639).
    await mgr.signinRedirect({
      prompt: "none",
      redirect_uri: here(),
      state: hereState(),
      redirectMethod: "replace",
    });
    return { kind: "loading" };
  } catch {
    return signedOutState(t("signIn.unreachable"));
  }
}

/**
 * The account this tab loaded is the `sub` of its sign-in. A sign-in without one records `null`: the tab then refuses its
 * writes rather than send them unchecked (US-QS-07, P-04).
 */
const recordAccountOf = (user: User) => {
  tabAccount.sub = user.profile?.sub ?? null;
};

// Without a sign-in in this tab: an expired demo session ends at the welcome page (US-ACC-07); otherwise the one silent check
// of the tab may pick up a live session (US-ACC-01).
async function noUser(mgr: UserManager, retrying: boolean): Promise<State> {
  const expired = await expiredDemo(mgr);
  if (expired) return expired;
  // Without network a kept sign-in whose token ran out cannot be checked (US-QS-30): no redirect and no welcome page, which
  // would read as a sign-out. The start fails for the network and runs again once it is back.
  if (!isOnline() && (await mgr.getUser()))
    return { kind: "error", ...(await failureOf(new TypeError(), retrying)) };
  if (!shouldTrySilently()) return signedOutState();
  // A live session at the sign-in service (app token lost, other port, cleared site data) is picked up
  // without showing a login page (US-ACC-01); without one the service answers `login_required` at once.
  window.sessionStorage.setItem(SILENT_TRIED, "1");
  return silentAttempt(mgr);
}

async function loadState(mgr: UserManager, retrying: boolean): Promise<State> {
  try {
    // Read and cleared at once: Strict Mode runs the load twice, and only the first run acts on the intent.
    const intent = window.sessionStorage.getItem(REGISTER);
    window.sessionStorage.removeItem(REGISTER);
    const q = new URLSearchParams(window.location.search); // read before processReturn cleans the address
    const answered = q.has("code") || q.has("error");
    // The sign-in service holds a session that needs an interaction first: this tab knows of it (US-QS-32).
    // `login_required` says it holds none, so a flag left by an earlier sign-in in this tab goes (US-QS-32).
    const error = q.get("error") ?? "";
    if (LIVE_ERRORS.includes(error)) window.sessionStorage.setItem(LIVE, "1");
    else if (error === "login_required") window.sessionStorage.removeItem(LIVE);
    const user = await processReturn(mgr, intent !== null);
    const registering = await registerReturn(mgr, intent, user, answered);
    if (registering) return registering;
    const switching = await switchReturn(mgr, intent, user);
    if (switching) return switching;
    // A kept sign-in whose token ran out is renewed first, so the start goes on as signed in with it (US-ACC-01, issue 3343).
    const opened = await renewOnOpen(mgr, user, retrying);
    if (opened.state) return opened.state;
    if (!opened.user) return noUser(mgr, retrying);
    // The sign-in service handed out a token, so its session lives and this tab knows of it (US-QS-32).
    window.sessionStorage.setItem(LIVE, "1");
    // The account this tab loaded: its writes go out only under it, whatever the shared sign-in storage says later (US-QS-07, P-04).
    recordAccountOf(opened.user);
    const account = await getAccount(apiUrl(env), opened.user.access_token);
    // Phases, due dates and "today" are computed in the time zone of the profile (NFR-08, US-ACC-02).
    setProfileTimeZone(account.timeZone ?? null);
    return { kind: "signedIn", account };
  } catch (e) {
    if (e instanceof Error && e.message === "not_signed_in") {
      await mgr.removeUser();
      return signedOutState();
    }
    if (e instanceof Error && e.message === "invitation_required")
      return { kind: "invitationNeeded" };
    return { kind: "error", ...(await failureOf(e, retrying)) };
  }
}

export function useSession() {
  const manager = useMemo(newManager, []);
  const [state, setState] = useState<State>({ kind: "loading" });
  const shown = useRef(state); // the state on screen, read by the back/forward cache handler (restoredPage)
  const failed = useRef(false); // the last load failed: a retry that fails again says so (US-QS-32)
  useEffect(() => {
    shown.current = state;
    // A session that ended, however it did, leaves nothing of the keeper on the device; a sign-in that failed ends none.
    // An account without an invitation has nothing kept, so what an earlier one left goes too (P-05).
    if ((state.kind === "signedOut" && !state.error) || state.kind === "invitationNeeded")
      void forgetKept();
  }, [state]);

  // The session ended at the sign-in service, so this tab no longer knows of a live one (US-QS-32).
  const ended = useCallback(() => {
    window.sessionStorage.removeItem(LIVE);
    setState({ kind: "signedOut", hint: t("session.ended") });
  }, []);

  const load = useCallback(async () => {
    const retrying = failed.current;
    setState({ kind: "loading" });
    let mgr: UserManager;
    try {
      mgr = await manager;
    } catch {
      // The sign-in library did not load (a failed chunk): load is the one place that tells the person (US-ACC-01).
      setState({ kind: "error", text: t("library.failed"), reloadPage: true });
      return;
    }
    let next = await loadState(mgr, retrying);
    // Without a network the app opens with the account kept on this device, when there is one (US-QS-30).
    if (next.kind === "error" && next.code === NETWORK_DOWN) {
      const kept = await import("./session-kept").then(
        (k) => k.keptStart({ api: apiUrl(env), manager, ended, setState }),
        () => undefined,
      );
      next = kept ?? next;
    }
    failed.current = next.kind === "error";
    setState(next);
  }, [manager, ended]);

  useEffect(() => {
    void load();
    const restored = restoredPage(
      () => shown.current.kind,
      () => void load(),
    );
    window.addEventListener("pageshow", restored);
    const unwatch = watchSessionEnd(manager, ended);
    const unretry = retryWhenBack(
      () => shown.current.kind,
      () => void load(),
    );
    return () => {
      window.removeEventListener("pageshow", restored);
      unwatch();
      unretry();
    };
  }, [manager, load, ended]);

  const token = useCallback(() => accessToken(manager, ended), [manager, ended]);
  const actions = useMemo(() => sessionActions(manager, setState, apiUrl(env)), [manager]);

  return { state, token, reload: load, ...actions };
}
