import type { ReactNode } from "react";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { texts } from "@/shared/lib/text-rules/texts";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton } from "@/shared/ui/skeleton";
import table from "../collection-area.de.json";

/*
 * The frame of the loading picture of "Sammlung" around the mode's body (SG-STATE-02, issue 2252): the titles and the rooms
 * of the header and of the switch. The start chunk carries this file, so it imports no header, no link, no module barrel
 * and no mode's shape (`collection-mode-body`).
 */

const t = texts(table);

/** The title of the plants' management of locations and the name of its way back (US-LIC). */
export const MANAGE_TITLE = t("manage.title");
export const MANAGE_BACK = t("manage.back");
/** The name of the destination, the large title of its start page (US-QS-32). */
export const COLLECTION_TITLE = t("title");

/**
 * A block of the header: its box keeps the size of the loaded header from the first frame (DS-52), and the block itself
 * shows only after the delay (DS-57), so a fast load draws nothing.
 */
function HeaderBlock({ className }: { className: string }) {
  return (
    <div className={className}>
      <DelayedSkeleton>
        <Skeleton className="h-full w-full rounded-full" />
      </DelayedSkeleton>
    </div>
  );
}

/**
 * The room of "+", the last action of the header (SG-HEAD-05, US-QS-32): 44 px, painted 36 px in the top bar. The menu
 * ("Ansicht", "Mehr") comes with the content, left of "+", so nothing in the bar moves.
 */
export function AddRoom() {
  return <HeaderBlock className="size-11 shrink-0 page-bar:py-1" />;
}

/**
 * The room of the way back of the management of locations: the chevron, from 368 px on with the parent's title beside it
 * ("Sammlung", SG-HEAD-04), as the loaded bar has room for both there (measured at 100 % text).
 */
export function BackRoom() {
  return <HeaderBlock className="h-11 w-11 shrink-0 min-[23rem]:w-[127px]" />;
}

/** Below the title of a list page: the room of the switch of the four modes, then the body of the mode (`SammlungHeader`). */
export function CollectionBody({ children }: { children: ReactNode }) {
  return (
    <Stack dense fill>
      <HeaderBlock className="h-[52px] w-full" />
      {children}
    </Stack>
  );
}
