import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  useReportActions,
  type ReportActions,
} from "@/shared/patterns/navigation/page-header/add-action/add-action";
import { PageHeader, type PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { PLANTS_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { useMemo } from "react";
import type { CollectionShape } from "./collection-mode";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  AddRoom,
  COLLECTION_TITLE,
  CollectionBody,
  MANAGE_BACK,
  MANAGE_TITLE,
} from "./collection-body/collection-body";
import { CollectionModeSkeleton } from "./collection-mode-body/collection-mode-body";

/** What the bar holds while a view is on its way: only the room of "+", last (SG-HEAD-05, US-QS-32). */
function waitingBar(): PageActions {
  return [<AddRoom key="add" />];
}

/**
 * Keeps that room in the bar of the loaded area while the code of a view is on its way, and tells the area that the list is
 * on its way (SG-STATE-02, US-QS-32).
 */
export function WaitingBar({ report }: { report: ReportActions }) {
  const actions = useMemo(() => waitingBar(), []);
  useReportActions(report, actions, "pending");
  return null;
}

/**
 * The management of locations until its code is there: its title and way back as its `FullView` has them, then the body. It
 * has no switch and no "+" (US-LIC, issue 2252).
 */
export function ManageWaiting({ shape }: { shape: CollectionShape }) {
  return (
    <Stack>
      <PageHeader
        fallback
        title={MANAGE_TITLE}
        back={{ label: MANAGE_BACK, to: PLANTS_MODE_ADDRESS }}
      />
      <CollectionModeSkeleton shape={shape} />
    </Stack>
  );
}

/**
 * The route's fallback of "Sammlung" until its chunk is there (issue 1727, as "Entdecken" in issue 1697): the title stands
 * at once as the one h1 (its focus waits for the page's own heading, RouteFocus), the switch and the actions keep the
 * room of the loaded header, and the blocks and the mode's body wait for the delay. The distances are those of
 * `SammlungHeader`: nothing between the title and the switch below `lg`, so the body does not move (issue 2252).
 */
export function CollectionRouteSkeleton({ shape }: { shape: CollectionShape }) {
  // The frame of `CollectionArea`, one screen like it (US-QS-15, US-QS-19): the same fit attributes, so the frame has the
  // height of the loaded page and nothing below the title moves when the page replaces the fallback.
  return (
    <LayerHost placeholder className="min-h-0">
      {shape.managing ? (
        <ManageWaiting shape={shape} />
      ) : (
        <>
          {/* The title is the page's header (US-QS-32): in the top bar below lg, where the page's own header goes. */}
          <div data-title-row="" className="lg:pb-2">
            <PageHeader large fallback title={COLLECTION_TITLE} actions={waitingBar()} />
          </div>
          <CollectionBody>
            <CollectionModeSkeleton shape={shape} />
          </CollectionBody>
        </>
      )}
    </LayerHost>
  );
}
