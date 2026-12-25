import * as React from "react";
import { createPortal } from "react-dom";
import { LayerScope } from "@/shared/ui/layer-scope";
import { NetworkScope } from "@/shared/platform/browser/network-need/network-need.scope";
import { useScrollAccess } from "@/shared/ui/dialog.scroll-access";
import { useFormBarHost } from "@/shared/ui/form-bar.host";
import { OfflineNote } from "@/shared/patterns/states/offline-note/offline-note";

/**
 * The primary action of a layer is the trailing item of its top bar (US-QS-32, DS-62, SG-SHEET-04): the container's bar has
 * a place for it at the trailing edge, outside the scroll region, so it never scrolls away and nothing sits below the content.
 * Without a container the action stays in place at the end of the layer. It does not register as a form's bar does (the close
 * control stays with it, as for "Fertig" of a filter). A form inside the layer that draws its own bar has the one confirming
 * action of the bar: the primary action then gives way, so the trailing place never holds two filled buttons (DS-62).
 */
function PrimaryAction(props: { children: React.ReactNode }) {
  const host = useFormBarHost();
  if (host?.active) return null;
  if (host?.slots) return createPortal(props.children, host.slots.trailing);
  return host ? null : <div className="flex flex-col gap-2">{props.children}</div>;
}

/**
 * The body of a layer inside its sheet or dialog (US-QS-15, DS-59): the quick actions under the title, the scroll region and the
 * primary action. The layer is never a pane (US-QS-32); the folder keeps its name because `PaneRegion` lives in it.
 */
export function LayerBody({
  children,
  primaryAction,
  topAction,
}: {
  children: React.ReactNode;
  primaryAction?: React.ReactNode;
  topAction?: React.ReactNode;
}) {
  const [region, setRegion] = React.useState<HTMLElement | null>(null);
  useScrollAccess(region);
  return (
    // One scope for the layer's controls, its quick actions included: the offline note agrees with them (issue 3223).
    <NetworkScope>
      <div data-layer-body="" className="flex min-h-0 flex-1 flex-col gap-4">
        {/* The quick actions of a layer stay under its title, above the scroll region, so the filled one never scrolls away (US-QS-15). The sheet counts them with its header for the heights, except a line of feedback in them (`data-sheet-feedback`, issue 2734). */}
        {topAction ? (
          <div data-sheet-pinned="" className="flex flex-col gap-2">
            {topAction}
          </div>
        ) : null}
        {/* The content of the layer is the scroll region of the sheet and the dialog: the top bar with the title and the primary action stays (US-QS-15, US-QS-32). */}
        {/* A word wider than the layer breaks at a syllable with a hyphen, as in the rows of a list (DS-63): a long name of a plant no longer widens the layer at 200 % text. */}
        {/* The margin and the padding are the 1 rem that the sheet and the dialog keep around the content: the region reaches to their edge, so the focus ring of a control at its edge is not clipped and a content that is a little too wide spills into the padding, as it did before the region scrolled. */}
        <div
          ref={setRegion}
          data-scroll-region=""
          className="-m-4 min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 [overflow-wrap:anywhere] hyphens-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {/* While the device is offline the same note as at the top of the page stands first in the scroll region, under the title and the quick actions (SG-STATE-05, SG-FEED-02, issue 1866): in the flow, so it covers no control, and inside the region, so the browser keeps the rows in view in place when it appears while the content is scrolled (scroll anchoring, SG-FEED-05). */}
          <OfflineNote where="sheet" className="mb-4" />
          <LayerScope.Provider value>{children}</LayerScope.Provider>
        </div>
        {primaryAction ? <PrimaryAction>{primaryAction}</PrimaryAction> : null}
      </div>
    </NetworkScope>
  );
}
