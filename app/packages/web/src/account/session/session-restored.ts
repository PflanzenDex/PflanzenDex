import { tabAccount } from "../../shared/data";
import { keptSub, likelySignedIn } from "../api/sign-in-client";
import { forgetSignInEntry } from "../api/sign-in-history";
import { page as currentPage } from "./session-demo";

// A page that comes back from the back/forward cache shows what it showed when it left (issue 3215). A count that a sign-in
// left is stale then and goes. The welcome page, or the loading picture of a return, loads again while a sign-in is kept on
// this device; other states stay. A restored return would otherwise keep the loading picture (Forward reaches it from the cache).
// A signed-in page stays only while the sign-in kept on this device is the account this tab loaded (issue 3246): after a
// sign-out in another tab, or with another account kept, it hides its content at once and loads again. The reload is a fresh
// script context, so no data of the old account survives it (P-04, P-05).
export function restoredPage(shown: () => string, load: () => void) {
  return (event: PageTransitionEvent) => {
    if (!event.persisted) return;
    forgetSignInEntry();
    const picture = shown();
    if (picture === "signedIn") {
      const kept = keptSub();
      if (kept === undefined || kept !== tabAccount.sub) {
        document.documentElement.style.visibility = "hidden";
        currentPage.reload();
      }
      return;
    }
    if ((picture === "signedOut" || picture === "loading") && likelySignedIn()) load();
  };
}
