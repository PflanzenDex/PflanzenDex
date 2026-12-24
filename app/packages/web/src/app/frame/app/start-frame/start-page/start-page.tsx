import type { ReactNode } from "react";
import {
  BRAND_HREF,
  DISCOVER_ADDRESS,
  DISCOVER_VIEW_KEY,
  FRIENDS_ADDRESS,
  OPERATOR_ADDRESS,
  isTabStart,
  startTitleOf,
} from "@/shared/patterns/navigation/nav-item";
import { COLLECTION_ADDRESS } from "@/shared/patterns/navigation/navigation/sammlung-address";
import { PageSkeleton } from "@/shared/patterns/states/page-skeleton/page-skeleton";
import { TodaySkeletonBody } from "@/shared/patterns/skeletons/today-skeleton-body/today-skeleton-body";
import { FriendsPageBody } from "@/shared/patterns/skeletons/friends-page-body/friends-page-body";
import { OperatorRouteBody } from "@/account";
import { DiscoverBody } from "@/app/destinations/discover-area/discover-body/discover-body";
import { discoverViewOf, useSuggestionsOn } from "@/app/destinations/discover-area/discover-mode";
import { readStored } from "@/shared/platform/browser/storage";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useCollectionShape } from "@/app/destinations/collection-area/collection-mode";
import {
  AddRoom,
  BackRoom,
  COLLECTION_TITLE,
  CollectionBody,
  CollectionModeSkeleton,
  MANAGE_TITLE,
} from "@/app/destinations/collection-area/collection-body/collection-body";

/** What the start draws in the main column: the title with its rooms, and the body of the address below it. */
export type StartPage = {
  title: string | null;
  /** The large title of the start page of a tab (US-QS-32, SG-HEAD-01). */
  large: boolean;
  /** A list page of a tab has no distance of its own between the title and the body, as its `SammlungHeader` lays them out. */
  flush: boolean;
  /** The room of the way back before the title and that of "+" after it (issue 2252). */
  lead?: ReactNode;
  room?: ReactNode;
  body: ReactNode;
};

/**
 * The page of the address, the picture its route shows while it loads (issue 2230): "Heute" for the root and for "Heute" (the
 * root redirects there), "Betreiber" for its page, "Freunde" and "Entdecken" since issue 2243, "Sammlung" since issue 2252
 * (the mode from the address, the device and the switches, as the route's fallback reads it). Every other address keeps the
 * generic page skeleton.
 */
export function useStartPage(pathname: string, search: string, narrow: boolean): StartPage {
  // No account and no feature state before the shell loads: every function counts as on (`useFeature`), as the route's
  // fallback reads it then, so the start and the route pick the same mode (issue 2243).
  const suggestionsOn = useSuggestionsOn();
  const shape = useCollectionShape(search);
  const address = pathname === "/" ? BRAND_HREF : pathname;
  const page = {
    title: startTitleOf(pathname, narrow),
    large: isTabStart(pathname, narrow),
    flush: false,
  };
  if (address === BRAND_HREF) return { ...page, body: <TodaySkeletonBody /> };
  if (address === OPERATOR_ADDRESS) return { ...page, body: <OperatorRouteBody /> };
  if (address === FRIENDS_ADDRESS) return { ...page, body: <FriendsPageBody /> };
  if (address === DISCOVER_ADDRESS) {
    const stored = readStored(DISCOVER_VIEW_KEY) ?? null;
    const view = discoverViewOf(search, stored, suggestionsOn);
    return { ...page, flush: true, body: <DiscoverBody view={view} /> };
  }
  if (address !== COLLECTION_ADDRESS) return { ...page, body: <PageSkeleton /> };
  // The management of locations is a view of its own with a way back, not a mode under the switch (US-LIC).
  if (shape.managing)
    return {
      title: MANAGE_TITLE,
      large: false,
      flush: false,
      lead: <BackRoom />,
      body: <CollectionModeSkeleton shape={shape} />,
    };
  return {
    title: COLLECTION_TITLE,
    large: true,
    flush: true,
    room: <AddRoom />,
    body: <CollectionBody shape={shape} />,
  };
}

/** The title and the body in the main column: a list page keeps them together, every other page has 8 px between them. */
export function StartColumn(props: { page: StartPage; title: ReactNode; body: ReactNode }) {
  if (!props.page.flush)
    return (
      <Stack dense>
        {props.title}
        {props.body}
      </Stack>
    );
  return (
    <>
      {/* From `lg` the title row of the page keeps 8 px below it (`SammlungHeader`). */}
      <div className="lg:pb-2">{props.title}</div>
      {props.body}
    </>
  );
}
