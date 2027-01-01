import type { ReactNode } from "react";
import {
  EXCHANGE_PATH,
  MATCH_PATH,
  PATHS,
} from "@/shared/patterns/navigation/navigation/navigation";
import {
  MATCH_HELP_PATH,
  isExchangePath,
  isMatchCardPath,
} from "@/shared/patterns/navigation/navigation/friends-address";
import { accountPageOf } from "@/shared/patterns/navigation/navigation/account-address";
import {
  pushedPageKindOf,
  type PageKind,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { readStored } from "@/shared/platform/browser/storage";
import { TodaySkeleton } from "@/today";
import {
  FriendCollectionRouteSkeleton,
  FriendsRouteSkeleton,
  PlantRouteSkeleton,
  ProfileRouteSkeleton,
} from "./route-skeletons/route-skeletons";
import { ExchangeRouteSkeleton, MatchRouteSkeleton } from "@/swap";
import { AccountRouteSkeleton } from "@/app/destinations/account-area/account-area.skeleton";
import { sectionOf } from "@/app/destinations/account-area/account-model/account-model";
import { CollectionRouteSkeleton } from "@/app/destinations/collection-area/collection-area.skeleton";
import { todaySectionFallback } from "@/app/destinations/today-area/today-area.skeleton";
import { OperatorRouteSkeleton } from "./operator-route-skeleton/operator-route-skeleton";
import { DiscoverRouteSkeleton } from "@/app/destinations/discover-area/discover-area.skeleton";
import {
  DISCOVER_VIEW_KEY,
  discoverViewOf,
  useSuggestionsOn,
} from "@/app/destinations/discover-area/discover-view";
import { VIEW_KEY, sammlungShapeOf, useOfferedView, type SammlungView } from "@/app/sammlung-view";

/** What the fallback reads from the shell: whether the suggestions are offered (US-ENT, US-ONB-09) and which modes of "Sammlung" are. */
export type FallbackState = {
  suggestionsOn: boolean;
  offered: (v: SammlungView) => boolean;
};

/** The fallback of the address the shell shows now, with the switches it reads (see `routeFallbackOf`). */
export function useRouteFallback(pathname: string, search: string): ReactNode | undefined {
  const suggestionsOn = useSuggestionsOn();
  const offered = useOfferedView();
  return routeFallbackOf(pathname, search, { suggestionsOn, offered });
}

/** An offer or a request of the exchange, the help of the match deck and the details of a match card are pages of their own (US-QS-32). */
const hasOwnPage = (pathname: string) =>
  isExchangePath(pathname) || pathname === MATCH_HELP_PATH || isMatchCardPath(pathname);

/** The pushed pages of a tab with a shape of their own; the other kinds keep the generic skeleton (US-QS-32, issue 1697). */
const PUSHED: Partial<Record<PageKind, () => ReactNode>> = {
  species: () => <ProfileRouteSkeleton />,
  plant: () => <PlantRouteSkeleton />,
};

/** The fallback of the addresses that name a page or a section below a tab or "Konto". */
function belowFallback(pathname: string): ReactNode | undefined {
  // The generic page skeleton of the boundary (US-QS-32).
  if (hasOwnPage(pathname)) return undefined;
  if (pathname.startsWith(`${PATHS.friends}/`)) return <FriendCollectionRouteSkeleton />;
  const kind = pushedPageKindOf(pathname);
  if (kind !== null) return PUSHED[kind]?.();
  if (pathname.startsWith(PATHS.account))
    return <AccountRouteSkeleton section={sectionOf(pathname)} page={accountPageOf(pathname)} />;
  return undefined;
}

/**
 * The fallback of a route's Suspense boundary (US-QS-14, issues 1697 and 1727): "Heute" and its sections, "Entdecken",
 * "Sammlung", the page of a plant, "Freunde", the exchange, the match deck, a friend's collection, the species profile, and
 * "Konto" show the shape of their page before their part is there, the mode or section the address names included. Other
 * routes keep the generic page skeleton of the route boundary (`undefined`).
 */
export function routeFallbackOf(
  pathname: string,
  search: string,
  state: FallbackState,
): ReactNode | undefined {
  // The root address redirects to "Heute" (US-QS-16): the same skeleton, so the redirect changes nothing on screen (issue 2230).
  if (pathname === PATHS.today || pathname === "/") return <TodaySkeleton />;
  if (pathname.startsWith(`${PATHS.today}/`)) return todaySectionFallback(pathname);
  if (pathname === PATHS.discover)
    return (
      <DiscoverRouteSkeleton
        view={discoverViewOf(search, readStored(DISCOVER_VIEW_KEY) ?? null, state.suggestionsOn)}
      />
    );
  if (pathname === PATHS.collection)
    return (
      <CollectionRouteSkeleton
        shape={sammlungShapeOf(search, readStored(VIEW_KEY) ?? null, state.offered)}
      />
    );
  if (pathname === PATHS.operator) return <OperatorRouteSkeleton />;
  if (pathname === PATHS.friends) return <FriendsRouteSkeleton />;
  // The exchange and the match deck are addresses of their own below "Freunde": they come before the friend's collection.
  if (pathname === EXCHANGE_PATH) return <ExchangeRouteSkeleton />;
  if (pathname === MATCH_PATH) return <MatchRouteSkeleton />;
  return belowFallback(pathname);
}
