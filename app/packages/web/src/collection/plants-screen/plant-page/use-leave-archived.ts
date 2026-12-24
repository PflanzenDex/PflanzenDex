import { useLocation, useNavigate } from "react-router";
import { PLANTS_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { inAppBelow, pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";

/** The history state a row of the plants list gives the page it opens: the list below it holds the undo of an archive in place. */
const OPENED_FROM_LIST = "openedFromList";
export const fromListState = (): Record<string, unknown> =>
  pushedState({ [OPENED_FROM_LIST]: true });

/**
 * Where the page of a plant goes after "Pflanze archivieren" worked (US-BES-07, SG-FEED-03, P-10): to the list of the plants,
 * the one place that shows the row "„Name“ archiviert · Rückgängig" for the undo window. When the keeper opened the page from a
 * row of that list (`fromListState`), it is one entry back, so the list shows as it was and holds no copy of itself. For any
 * other way in (the phases, a link of another page, a direct link, a reload) one step back would land where no row can show
 * the undo, so the page is replaced by the list: the undo is never lost silently.
 */
export function useLeaveArchived(): () => void {
  const navigate = useNavigate();
  const { state } = useLocation();
  return () => {
    const fromList = (state as Record<string, unknown> | null)?.[OPENED_FROM_LIST] === true;
    if (fromList && inAppBelow(state, PLANTS_MODE_ADDRESS)) void navigate(-1);
    else void navigate(PLANTS_MODE_ADDRESS, { replace: true });
  };
}
