import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { RESULT_SAID } from "@/shared/platform/routing/route-focus/quiet-steps";
import type { UnlockEntry } from "../model/unlock-api";
import { functionAddress, isShownLocked } from "../model/unlock-texts";

/**
 * The functions whose unlock ends on the opened function itself (US-ONB-05, US-QS-32, F-0336): its page names the next step
 * with a control of its own ("Freund hinzufügen" on the empty "Freunde"), so the lock page shows no result box and no link
 * that only leads there. The other functions keep their status line until their page says its next step the same way.
 */
const LANDS_ON_FUNCTION: ReadonlySet<string> = new Set(["friends"]);

export const landsOnFunction = (id: string): boolean => LANDS_ON_FUNCTION.has(id);

/**
 * Replaces the address of the lock page with the address of the function once the unlock is stored and the lock states say
 * so (SG-FEED-01: the result shows as the changed state, here the page itself). `replace` takes the lock page out of the
 * history, so Back does not lead into it again. A lock page that stands at the function's own address (`useLockPages`) turns
 * into the page by itself and needs no move. Returns whether the page is on its way to the function: it shows no result box
 * and no link then, and its buttons stay off until the address has changed.
 */
export function useLandOnFunction(
  id: string,
  entry: UnlockEntry | undefined,
  message: string | null,
): boolean {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const target = functionAddress(id);
  const lands = landsOnFunction(id);
  const opened = message !== null && entry !== undefined && !isShownLocked(entry);
  useEffect(() => {
    // The tapped button goes with the lock page: the state moves the focus to the heading of the function, also on a lock
    // page that was loaded by its address (a plain replace there counts as a redirect and moves none). The focused heading
    // names the function, so no title is announced on top (US-QS-32).
    if (opened && lands && pathname !== target)
      navigate(target, { replace: true, state: RESULT_SAID });
  }, [opened, lands, pathname, target, navigate]);
  return lands && message !== null;
}
