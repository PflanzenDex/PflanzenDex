import { useEffect } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import table from "../../../wishlist.de.json";

const t = texts(table);

/**
 * Set when a destination shows the wishlist below its own title (US-QS-14). `onActions` takes the two trailing actions of the
 * bar, which then belong to the destination's header (SG-HEAD-05, US-WUN-03); `onFullView` says that a page of its own (a
 * wish, the bought or discarded wishes) replaces the title area (SG-HEAD-04).
 */
export type Host = {
  onCaption: (text: string | null) => void;
  onActions?: (actions: PageActions | null) => void;
  onFullView?: (open: boolean) => void;
};

/**
 * Tells the host the count line of the loaded list, none for an empty list (the empty state says it, F-0165), and takes it
 * back when the page goes away (US-QS-14).
 */
export function ReportCaption({ host, open }: { host: Host | undefined; open: number }) {
  useEffect(() => {
    host?.onCaption(
      open === 0
        ? null
        : open === 1
          ? t("page.caption.one")
          : t("page.caption.other", { count: open }),
    );
    return () => host?.onCaption(null);
  }, [host, open]);
  return null;
}

/** Tells the host that the page shows a page of its own, and takes it back when the page goes away. */
export function useReportFullView(host: Host | undefined, pushed: boolean) {
  useEffect(() => {
    host?.onFullView?.(pushed);
    return () => host?.onFullView?.(false);
  }, [host, pushed]);
}
