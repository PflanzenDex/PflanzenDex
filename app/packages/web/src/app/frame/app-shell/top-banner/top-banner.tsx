import { useEffect } from "react";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { useOnline } from "@/shared/platform/browser/network";
import {
  OFFLINE_ANNOUNCEMENT,
  OfflineNote,
} from "@/shared/patterns/states/offline-note/offline-note";
import { PAGE_MARGIN } from "@/shared/patterns/layout/page-sections/page-margin";

/**
 * The one banner at the top of the content, under the top bar (SG-STATE-05, SG-FEED-02, DS-54): the offline note, in the flow
 * in the margin of the page (`PAGE_MARGIN`, DS-21), so it covers nothing; at the scroll top it moves the content down by its height, and
 * while the page is scrolled the browser keeps the visible rows in place (scroll anchoring, SG-FEED-05). The shell announces
 * the state once when it begins (DS-69, SG-FEED-04); the same note under the title of an open sheet or layer is no live
 * region (`OfflineNote`, issue 1866), so a sheet adds no second reading.
 */
export function TopBanner() {
  const online = useOnline();
  const announce = useAnnounce()?.announce;
  useEffect(() => {
    if (!online) announce?.(OFFLINE_ANNOUNCEMENT);
  }, [online, announce]);
  return <OfflineNote where="top" className={PAGE_MARGIN.around} />;
}
