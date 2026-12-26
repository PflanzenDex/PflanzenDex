import { useEffect, useState, type ReactNode } from "react";
import {
  BRAND_HREF,
  DISCOVER_ADDRESS,
  DISCOVER_VIEW_KEY,
  FRIENDS_ADDRESS,
  OPERATOR_ADDRESS,
  isTabStart,
  startTitleOf,
} from "@/shared/patterns/navigation/nav-item";
import {
  COLLECTION_ADDRESS,
  managesLocations,
  SAMMLUNG_VIEW_KEY,
  VIEW_PARAM,
} from "@/shared/patterns/navigation/navigation/sammlung-address";
import { PageSkeleton } from "@/shared/patterns/states/page-skeleton/page-skeleton";
import { TodaySkeletonBody } from "@/shared/patterns/skeletons/today-skeleton-body/today-skeleton-body";
import { FriendsPageBody } from "@/shared/patterns/skeletons/friends-page-body/friends-page-body";
import { OperatorRouteBody } from "@/account";
import { DiscoverBody } from "@/app/destinations/discover-area/discover-body/discover-body";
import { discoverViewOf, useSuggestionsOn } from "@/app/destinations/discover-area/discover-mode";
import { readStored } from "@/shared/platform/browser/storage";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
import {
  AddRoom,
  BackRoom,
  COLLECTION_TITLE,
  CollectionBody,
  MANAGE_TITLE,
} from "@/app/destinations/collection-area/collection-body/collection-body";

/*
 * The body of a mode of "Sammlung" is a chunk of its own, for the first load has no room for the shapes of all modes (DS-08,
 * issue 2252). The title and the rooms of the switch and of the bar stand from the first frame, the body appears below them.
 */
const ModeBody = lazyPage(() =>
  import("@/app/destinations/collection-area/collection-mode-body/collection-mode-body").then(
    (m) => ({ default: m.CollectionStartBody }),
  ),
);

/**
 * Draws that body without Suspense, whose fallback would hold the reveal for about 300 ms (issue 1645). A chunk that does
 * not arrive leaves the place empty: the route's own code fails then too and shows the error with its retry (P-10).
 */
function StartModeBody({ search }: { search: string }) {
  const [Body, setBody] = useState(() => ModeBody.loaded());
  useEffect(() => {
    if (!Body)
      void ModeBody.load().then(
        (loaded) => setBody(() => loaded),
        () => undefined,
      );
  }, [Body]);
  return Body && <Body search={search} />;
}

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
  const params = new URLSearchParams(search);
  const body = <StartModeBody search={search} />;
  if (managesLocations(params, params.get(VIEW_PARAM) ?? readStored(SAMMLUNG_VIEW_KEY)))
    return { title: MANAGE_TITLE, large: false, flush: false, lead: <BackRoom />, body };
  return {
    title: COLLECTION_TITLE,
    large: true,
    flush: true,
    room: <AddRoom />,
    body: <CollectionBody>{body}</CollectionBody>,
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
