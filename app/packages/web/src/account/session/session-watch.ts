import type { UserManager } from "oidc-client-ts";
import { setLeftOverToken } from "../../shared/data";
import { endsSession } from "../api/renewal";

/**
 * Calls `ended` when the sign-in service ends the session or a silent renewal is refused; returns the way to stop. A renewal
 * that fails otherwise (no network, a timeout, the service's own trouble) keeps the session: it is renewed when it is asked
 * for again (US-QS-30, US-ACC-01, issue 3343). A failed library rejects the manager: the load tells the person about it, so
 * no listener attaches and the rejection is handled.
 */
export function watchSessionEnd(manager: Promise<UserManager>, ended: () => void): () => void {
  const renewalFailed = (error: unknown) => {
    if (endsSession(error)) ended();
  };
  const listening = manager.then(
    (mgr) => {
      mgr.events.addUserSignedOut(ended);
      mgr.events.addSilentRenewError(renewalFailed);
      return mgr;
    },
    () => null,
  );
  return () => {
    void listening.then((mgr) => {
      if (!mgr) return;
      mgr.events.removeUserSignedOut(ended);
      mgr.events.removeSilentRenewError(renewalFailed);
    });
  };
}

/** A start that failed runs again when the network returns, so what waits on the device is sent (US-QS-30). */
export function retryWhenBack(kind: () => string, load: () => void): () => void {
  const back = () => {
    if (kind() === "error") load();
  };
  window.addEventListener("online", back);
  return () => window.removeEventListener("online", back);
}

/**
 * The access token of the kept sign-in. One that ran out while the network was away is renewed silently when it is asked for
 * (US-QS-30): a renewal that reaches nothing keeps the old token and the session, a refused one ends it. The token that a
 * renewal left unrenewed is remembered: the API refuses it with 401, and that answer is the network, not a sign-in (issue 3343).
 */
export async function accessToken(
  manager: Promise<UserManager>,
  ended: () => void,
): Promise<string | undefined> {
  const mgr = await manager;
  const user = await mgr.getUser();
  if (!user?.expired) return user?.access_token;
  try {
    return (await mgr.signinSilent())?.access_token;
  } catch (error) {
    if (!endsSession(error)) {
      setLeftOverToken(user.access_token);
      return user.access_token;
    }
    ended();
    return undefined;
  }
}
