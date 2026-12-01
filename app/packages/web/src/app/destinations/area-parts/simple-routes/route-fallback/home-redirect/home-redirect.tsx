import { Navigate } from "react-router";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { friendLinkPending } from "@/shared/platform/browser/friend-link";
import { TodaySkeleton } from "@/today";

/**
 * "/" leads to "Heute" (US-QS-16), or to "Freunde" while the browser session keeps the code of an invitation link that has
 * not opened its layer yet: the sign-in of a new account returns to "/" and not to the page of the link (US-SOZ-01 IL-7).
 * A `Navigate` alone renders nothing, so the frame was empty until the redirect ran; the skeleton of "Heute" holds it
 * meanwhile, with its title where the page puts it (issue 2230).
 */
export function HomeRedirect() {
  return (
    <>
      <TodaySkeleton />
      <Navigate to={friendLinkPending() ? PATHS.friends : PATHS.today} replace />
    </>
  );
}
