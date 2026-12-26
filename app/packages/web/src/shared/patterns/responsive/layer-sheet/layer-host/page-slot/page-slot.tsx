import type { ReactNode } from "react";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { PaneRegion } from "../layer-pane/pane-region/pane-region";

/**
 * The pane of a pushed page (US-QS-32, DS-59, SG-NAV-04): the box in the pane column of a `LayerHost` that holds the page from
 * 1024 px, like the detail of a split view. The pane is a marked scroll region (DS-61): the page's own content scrolls inside
 * it, while the page beside it scrolls as one view.
 */
const PAGE_BOX = "flex min-h-0 w-96 max-w-full flex-1 shrink flex-col";

/**
 * The pushed page of a frame (US-QS-32): drawn from 1024 px, in the pane column of the frame, while the frame's content keeps
 * the list the page belongs to. Below 1024 px it draws nothing: the caller shows the page as the content of the frame, so the
 * page is a page of its own there (DS-58). The pane holds pages only: a layer of the frame (`?sheet=<id>`) is a centred form
 * sheet over the dimmed split view and never takes the pane, so the page stays on screen, mounted and in place, behind the
 * layer and after it (DS-59, SG-SHEET-02). An address that names no layer leaves the page where it is; the notice of the frame
 * says so beside it.
 */
export function PageSlot(props: { children: ReactNode }) {
  if (!useIsLg()) return null;
  return (
    <PaneRegion data-page-pane="" className={PAGE_BOX}>
      {props.children}
    </PaneRegion>
  );
}
