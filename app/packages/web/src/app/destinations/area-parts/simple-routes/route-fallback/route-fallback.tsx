import type { ReactNode } from "react";
import { UnlockWaiting } from "@/app/flows";
import {
  ArchivePageSkeleton,
  ImportWaiting,
  PotLabelWaiting,
  PrintLabelsWaiting,
  ZonesWaiting,
} from "@/collection";
import { DevicePagesWaiting } from "@/equipment";
import { BatchWaiting } from "@/monitoring";
import { CollectorCardsWaiting, MilestonesWaiting, ProgressWaiting } from "@/pokedex";
import {
  ARCHIVE_PATH,
  BATCH_PATH,
  CARDS_PATH,
  COLLECTION_DEVICES_PATH,
  EXCHANGE_PATH,
  IMPORT_PATH,
  LABELS_PATH,
  MATCH_PATH,
  MILESTONES_PATH,
  PATHS,
  PROGRESS_PATH,
  ZONES_PATH,
} from "@/shared/patterns/navigation/navigation/navigation";
import {
  EXCHANGE_ENTRIES,
  MATCH_ANSWERS_PATH,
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
  CardRouteSkeleton,
  FriendCollectionRouteSkeleton,
  FriendsRouteSkeleton,
  LayerHostFrame,
  PlantRouteSkeleton,
  ProfileRouteSkeleton,
} from "./route-skeletons/route-skeletons";
import { EntryWaiting, ExchangeRouteSkeleton, MatchCardWaiting, MatchRouteSkeleton } from "@/swap";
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

/**
 * The pages of the exchange and the match deck below their addresses (US-QS-32, issue 1697): one offer or request and one match
 * card. The help of the deck is part of the routes and needs no fallback.
 */
function exchangeFallback(pathname: string): ReactNode | undefined {
  if (isMatchCardPath(pathname)) return <MatchCardWaiting />;
  const entry = EXCHANGE_ENTRIES.find((e) => pathname.startsWith(`${EXCHANGE_PATH}/${e}/`));
  return entry ? <EntryWaiting entry={entry} /> : undefined;
}

/** A page that the Sammlung draws in its frame, so its fallback stands in the same one. */
const framed = (page: ReactNode) => <LayerHostFrame>{page}</LayerHostFrame>;

/** The list of "Entdecken" in its shape, made when it is needed: it reads the stored view. */
type DiscoverList = () => ReactNode;

/** The pushed pages of a tab with a shape of their own; the other kinds keep the generic skeleton (US-QS-32, issue 1697). */
const PUSHED: Partial<Record<PageKind, (pathname: string, discover: DiscoverList) => ReactNode>> = {
  species: () => <ProfileRouteSkeleton />,
  plant: () => <PlantRouteSkeleton />,
  device: () => framed(<DevicePagesWaiting device />),
  card: (pathname, discoverList) => {
    const discover = pathname.startsWith(`${PATHS.discover}/`);
    return (
      <CardRouteSkeleton
        tab={discover ? "discover" : "collection"}
        picture={!discover}
        list={discover ? discoverList() : <CollectorCardsWaiting />}
      />
    );
  },
};

/** The pages below "Sammlung" with an address of their own: their header and shape until their code is there (issue 1697). */
const OWN_PAGES: Record<string, () => ReactNode> = {
  [COLLECTION_DEVICES_PATH]: () => framed(<DevicePagesWaiting device={false} />),
  [ARCHIVE_PATH]: () => framed(<ArchivePageSkeleton />),
  [CARDS_PATH]: () => framed(<CollectorCardsWaiting />),
  [ZONES_PATH]: () => <ZonesWaiting />,
  [PROGRESS_PATH]: () => <ProgressWaiting />,
  [MILESTONES_PATH]: () => <MilestonesWaiting />,
  [LABELS_PATH]: () => <PrintLabelsWaiting />,
  [IMPORT_PATH]: () => <ImportWaiting />,
  [BATCH_PATH]: () => <BatchWaiting />,
};

/** The pages of a direct link with an id: the scanned pot label and the lock view (US-BES-17, US-ONB-05). */
function linkedFallback(pathname: string): ReactNode | undefined {
  if (pathname.startsWith("/label/")) return <PotLabelWaiting />;
  if (pathname.startsWith("/unlock/"))
    return <UnlockWaiting id={pathname.slice("/unlock/".length)} />;
  return undefined;
}

/** The fallback of the addresses that name a page or a section below a tab or "Konto". */
function belowFallback(pathname: string, discover: DiscoverList): ReactNode | undefined {
  if (isExchangePath(pathname) || isMatchCardPath(pathname)) return exchangeFallback(pathname);
  // The help and the private lists of the deck are part of the routes; anything they wait for shows the generic page skeleton
  // of the boundary (US-QS-32).
  if (pathname === MATCH_HELP_PATH || pathname === MATCH_ANSWERS_PATH) return undefined;
  if (pathname.startsWith(`${PATHS.friends}/`)) return <FriendCollectionRouteSkeleton />;
  const kind = pushedPageKindOf(pathname);
  if (kind !== null) return PUSHED[kind]?.(pathname, discover);
  const own = OWN_PAGES[pathname];
  if (own) return own();
  const linked = linkedFallback(pathname);
  if (linked) return linked;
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
  const discover = () => (
    <DiscoverRouteSkeleton
      view={discoverViewOf(search, readStored(DISCOVER_VIEW_KEY) ?? null, state.suggestionsOn)}
    />
  );
  if (pathname === PATHS.discover) return discover();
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
  return belowFallback(pathname, discover);
}
