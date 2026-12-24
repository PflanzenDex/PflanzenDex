import { useLocation, useNavigate } from "react-router";
import { ARCHIVE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { inAppBelow } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { openedFromArchive } from "../../archived/archived-list/from-archive";

/**
 * Where the chevron of the page of an archived plant leads (SG-NAV-05, F-0128): to the archive page, where the row stands. When
 * the keeper opened the plant from a row of that page (`fromArchiveState`), it is one entry back, so the page shows as it was
 * and holds no copy of itself. For any other way in (a direct link, a reload, a link of another page) one step back would leave
 * the archive out, so the page is replaced by the archive: the keeper never lands on a place the chevron did not name. The same
 * way leaves the page after a restore, so the undo row of the restore is always there to see (SG-FEED-03, P-10).
 */
export function useArchiveBack(): () => void {
  const navigate = useNavigate();
  const { state } = useLocation();
  return () => {
    if (openedFromArchive(state) && inAppBelow(state, ARCHIVE_PATH)) void navigate(-1);
    else void navigate(ARCHIVE_PATH, { replace: true });
  };
}
