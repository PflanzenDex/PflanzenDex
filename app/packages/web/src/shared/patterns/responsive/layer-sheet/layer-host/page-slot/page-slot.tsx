import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { cn } from "@/shared/lib/utils";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { PARAM } from "../../use-layer.history";
import { PaneRegion } from "../layer-pane/pane-region/pane-region";

/**
 * The pane of a pushed page (US-QS-32, DS-59, SG-NAV-04): the box in the pane column of a `LayerHost` that holds the page from
 * 1024 px, like the detail of a split view. It is as wide as the pane of a layer (`LayerPane`), so a layer that opens above the
 * page takes the same place. The pane is a marked scroll region (DS-61): the page's own content scrolls inside it, while the
 * page beside it scrolls as one view.
 */
const PAGE_BOX = "flex min-h-0 w-96 max-w-full flex-1 shrink flex-col";

/**
 * The pushed page of a frame (US-QS-32): drawn from 1024 px, in the pane column of the frame, while the frame's content keeps
 * the list the page belongs to. Below 1024 px it draws nothing: the caller shows the page as the content of the frame, so the
 * page is a page of its own there (DS-58). A layer of the frame that is open (`?sheet=<id>` names a mounted layer) takes the
 * pane while it is open: the page is hidden, not unmounted, so what the keeper typed or scrolled is still there when the layer
 * closes (US-QS-15). An address that names no layer leaves the page where it is; the notice of the frame says so beside it.
 */
export function PageSlot(props: { known: ReadonlySet<string>; children: ReactNode }) {
  const isLg = useIsLg();
  const sheet = useSearchParams()[0].get(PARAM);
  if (!isLg) return null;
  const covered = sheet !== null && props.known.has(sheet);
  return (
    <PaneRegion data-page-pane="" className={cn(PAGE_BOX, covered && "hidden")}>
      {props.children}
    </PaneRegion>
  );
}
