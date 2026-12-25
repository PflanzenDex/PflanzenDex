import type { UserManager } from "oidc-client-ts";
import { texts } from "../../shared/lib/text-rules/texts";
import { isDemoUser, keepDemoSession, startDemo } from "../api/demo-api";
import table from "../views/views.de.json";
import type { State } from "./session";

const t = texts(table);

// The page's own reload, in one place: a demo session starts again after it (US-ACC-07; tests replace it).
export const page = { reload: () => window.location.reload() };

type Press = (keys: string[], failed: string, detour: (mgr: UserManager) => Promise<void>) => void;

/** "Demo ausprobieren" (US-ACC-07): the demo session becomes the sign-in of this device, and the page starts again signed in. */
export function demoActions(press: Press, api: string, marker: string) {
  return {
    demoSignIn: () =>
      press([marker], t("demo.failed"), async (mgr) => {
        await keepDemoSession(mgr, await startDemo(api));
        window.sessionStorage.removeItem(marker);
        page.reload();
      }),
  };
}

/**
 * Ends a demo session at sign-out or account switch (US-ACC-07): its sign-in goes from this device and the page starts
 * again. Any other sign-in is left to the sign-in service, so the result is false for it.
 */
export async function endDemoIfKept(mgr: UserManager): Promise<boolean> {
  // An unreadable stored sign-in counts as none: the sign-out at the sign-in service then decides, as before.
  const current = await mgr.getUser().catch(() => undefined);
  if (!current || !isDemoUser(current)) return false;
  await mgr.removeUser();
  page.reload();
  return true;
}

/**
 * The welcome page of an expired demo session (US-ACC-07): the expired sign-in goes, and no silent check at the sign-in
 * service follows, because this device could hold a sign-in of another account there. Undefined for any other sign-in.
 */
export async function expiredDemo(mgr: UserManager): Promise<State | undefined> {
  const stale = await mgr.getUser();
  if (!stale || !isDemoUser(stale)) return undefined;
  await mgr.removeUser();
  // The demo ends with its account, so what waited for it goes (US-QS-30). The store is loaded here only (DS-08).
  const sub = stale.profile.sub;
  void import("../../shared/platform/outbox/store").then(
    (m) => m.dropAll(sub),
    () => undefined,
  );
  return { kind: "signedOut", hint: t("demo.expired") };
}
