// The start without a network and the end of what was kept for it (US-QS-30). Its own chunk: the start needs it only after a
// request reached nothing, and the end of a session only then.
import type { Dispatch, SetStateAction } from "react";
import type { UserManager } from "oidc-client-ts";
import { setProfileTimeZone, tabAccount, tabRefusal } from "../../shared/data";
import { forgetStoredAnswers, storedAccount } from "@/shared/request/stored-answers/stored-answers";
import { getAccount, type Account } from "../api/account-api";
import { keptSub } from "../api/sign-in-client";
import { accessToken } from "./session-watch";
import type { State } from "./session";

/** Stops waiting for the network. */
let stopWaiting: () => void = () => undefined;

export function forget(): Promise<void> {
  stopWaiting();
  return forgetStoredAnswers();
}

type Session = {
  api: string;
  manager: Promise<UserManager>;
  ended: () => void;
  setState: Dispatch<SetStateAction<State>>;
};

// The network returned: the account is read again and replaces the kept one, without starting the app again. No answer or a
// failing server leaves the kept one, and the next return of the network reads again.
async function readAccount(session: Session, kept: Account): Promise<void> {
  const { api, manager, ended, setState } = session;
  try {
    const token = await accessToken(manager, ended);
    // A stale tab asks nothing: the token may be of the account another tab signed in (US-QS-07, P-04).
    if (!token || (await tabRefusal())) return;
    // A token that is still expired was not renewed (no answer of the sign-in service): the account is not asked with it,
    // so no 401 of an old token can end the session. The next return of the network reads again (US-ACC-01, issue 3343).
    if ((await (await manager).getUser())?.expired) return;
    const account = await getAccount(api, token);
    // The account may have changed while the request was under way: nothing of the answer reaches this tab.
    if (await tabRefusal()) return;
    stopWaiting();
    setProfileTimeZone(account.timeZone ?? null);
    setState((s) => (s.kind === "signedIn" && s.account === kept ? { ...s, account } : s));
  } catch (e) {
    if (await tabRefusal()) return;
    const refusal = e instanceof Error ? e.message : "";
    if (refusal === "invitation_required") setState({ kind: "invitationNeeded" });
    if (refusal !== "not_signed_in") return;
    await (await manager).removeUser();
    ended();
  }
}

/**
 * The app as it opens without a network: signed in with the account kept for the sign-in of this device, or `undefined`
 * when none is kept for it. Another account's copy is never used (P-04).
 */
export async function keptStart(session: Session): Promise<State | undefined> {
  const sub = keptSub();
  if (sub === undefined) return undefined;
  const account = (await storedAccount(sub)) as Account | undefined;
  if (!account) return undefined;
  tabAccount.sub = sub;
  setProfileTimeZone(account.timeZone ?? null);
  stopWaiting();
  const back = () => void readAccount(session, account);
  window.addEventListener("online", back);
  stopWaiting = () => window.removeEventListener("online", back);
  return { kind: "signedIn", account };
}
