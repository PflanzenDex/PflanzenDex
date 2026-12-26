import { useEffect } from "react";
import type { ReportActions } from "@/shared/patterns/navigation/page-header/add-action/add-action";

/**
 * Set when a destination shows the wishlist below its own title (US-QS-14). `onActions` takes the trailing actions of the
 * bar, which then belong to the destination's header (SG-HEAD-05, US-WUN-03); `onFullView` says that a page of its own (a
 * wish, the bought or discarded wishes) replaces the title area (SG-HEAD-04).
 */
export type Host = {
  onActions?: ReportActions;
  onFullView?: (open: boolean) => void;
};

/** Tells the host that the page shows a page of its own, and takes it back when the page goes away. */
export function useReportFullView(host: Host | undefined, pushed: boolean) {
  useEffect(() => {
    host?.onFullView?.(pushed);
    return () => host?.onFullView?.(false);
  }, [host, pushed]);
}
