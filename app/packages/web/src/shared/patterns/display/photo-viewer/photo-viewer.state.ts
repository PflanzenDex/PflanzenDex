import { useLocation, useNavigate } from "react-router";
import { PAGE_PUSHED, inAppBelow } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { PHOTO_THUMB_ATTR, PHOTO_VIEWER_STATE as VIEWER } from "./photo-viewer.names";

/**
 * The open state of the viewer of one photo, `key` (US-QS-32, SG-PHOTO-05): opening pushes an entry at the same address with
 * the key in its state, so Back closes the viewer and lands on the page it came from. The state stays in the browser's entry,
 * so a reload keeps the viewer open on the same photo; the address names no photo (the bytes are private, P-05). The entry
 * keeps the state of the entry below (a layer's flags), and `keepFocus` makes the push no view change (RouteFocus). Closing
 * goes one step back; without an entry of the app below it (a test router without history) it replaces the entry instead.
 * `thumb` goes on the thumbnail that opens the viewer: the router names it to grow the photo from it and back into it
 * (US-QS-14, SG-MOTION-04).
 */
export function usePhotoViewer(key: string) {
  const location = useLocation();
  const navigate = useNavigate();
  const state = (location.state ?? {}) as Record<string, unknown>;
  const open = state[VIEWER] === key;
  const here = { pathname: location.pathname, search: location.search, hash: location.hash };
  return {
    open,
    thumb: { [PHOTO_THUMB_ATTR]: key },
    show: () =>
      void navigate(here, {
        state: { ...state, [VIEWER]: key, keepFocus: true, [PAGE_PUSHED]: true },
      }),
    close: () => {
      if (inAppBelow(location.state)) {
        void navigate(-1);
        return;
      }
      const rest = Object.fromEntries(Object.entries(state).filter(([name]) => name !== VIEWER));
      void navigate(here, { replace: true, state: { ...rest, keepFocus: true } });
    },
  };
}
