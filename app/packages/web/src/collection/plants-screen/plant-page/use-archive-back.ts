import { useLocation, useNavigate } from "react-router";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { inAppBelow } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { openedFromArchive } from "../../archived/archived-list/from-archive";
import { archiveSearch, plantsListSearch } from "../plant-layers/plant-forms/address/form-address";

/**
 * Where the chevron of the page of an archived plant leads (SG-NAV-05, F-0128): to the Archiv layer, where the row stands. When
 * the keeper opened the page from a row of that layer (`fromArchiveState`), it is one entry back, so the layer shows as it was
 * and holds no copy of itself. For any other way in (a direct link, a reload, a link of another page) one step back would leave
 * the archive out, so the page is replaced by the layer: the keeper never lands on a place the chevron did not name. The same
 * way leaves the page after a restore, so the undo row of the restore is always there to see (SG-FEED-03, P-10).
 */
export function useArchiveBack(): () => void {
  const navigate = useNavigate();
  const { state } = useLocation();
  return () => {
    if (openedFromArchive(state) && inAppBelow(state)) void navigate(-1);
    else
      void navigate(
        { pathname: PATHS.collection, search: archiveSearch(plantsListSearch("")) },
        { replace: true },
      );
  };
}
