import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { PATHS } from "@/shared/patterns/navigation/navigation/paths";
import { friendLinkPending } from "@/shared/platform/browser/friend-link";
import { restorePlace } from "@/shared/platform/routing/place-memory/restore";
import { TodaySkeleton } from "@/today";
import { restoreStack } from "./restore-stack";

/** The key of the first entry of a page load: a history that no navigation of the app has touched yet. */
const FIRST_ENTRY_KEY = "default";

/** Where the start leads: the invitation link of a friend code, else the place of the last visit, else "Heute". */
function startAddress(accountId: string, coldStart: boolean): string {
  if (friendLinkPending()) return PATHS.friends;
  return (coldStart ? restorePlace(accountId, Date.now()) : undefined) ?? PATHS.today;
}

/**
 * "/" leads to "Heute" (US-QS-16), or to "Freunde" while the browser session keeps the code of an invitation link that has
 * not opened its layer yet: the sign-in of a new account returns to "/" and not to the page of the link (US-SOZ-01 IL-7).
 * The cold start of the app (the first entry of the page load, the `start_url` "/") restores the tab and the page the
 * keeper left within 8 h (SG-SYS-02, US-QS-32). "Heute" is then the first entry of the history, the start page of the tab
 * lies above it, so the chevron and system Back of the restored page go down that stack and one more Back leaves the app
 * (SG-NAV-05). A place that no longer resolves opens "Heute". A deep link never reaches this route.
 * The skeleton of "Heute" holds the frame until the redirect ran, with its title where the page puts it (issue 2230).
 */
export function HomeRedirect({ accountId }: { accountId: string }) {
  const navigate = useNavigate();
  const coldStart = useLocation().key === FIRST_ENTRY_KEY;
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // The bar works while the skeleton shows. The history moves at the tap and this page leaves a moment later: a tab chosen
    // in between stays chosen (issue 2324).
    if (window.location.pathname !== "/") return;
    const address = startAddress(accountId, coldStart);
    if (!coldStart) {
      navigate(address, { replace: true });
      return;
    }
    // One task: the router renders the last of these entries only (it keeps the latest location).
    navigate(PATHS.today, { replace: true });
    for (const { to, state } of restoreStack(address)) navigate(to, { state });
  }, [accountId, coldStart, navigate]);
  return <TodaySkeleton />;
}
