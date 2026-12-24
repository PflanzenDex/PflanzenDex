import type { ReactElement } from "react";
import { Navigate, Route, useLocation } from "react-router";
import type { Species, Specimen } from "@pflanzendex/core";
import { loadSpecies, searchSpecies } from "@/catalog";
import { OldSpeciesSheet } from "@/pokedex";
import type { WishToPlant } from "@/wishlist";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { CollectionArea, DiscoverArea } from "../../area-parts/lazy-areas";
import {
  ARCHIVE_PATH,
  PATHS,
  legacyArchiveAddress,
  legacyComparisonAddress,
  legacyDeviceAddress,
  legacyMilestonesAddress,
  legacyPlantAddress,
  legacySpeciesSheet,
  legacyWishAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import {
  PAGE_TABS,
  pushedPagePattern,
  type PageTab,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { careProfile } from "./care-profile/care-profile";
import { catalogPicture } from "./catalog-picture/catalog-picture";
import { FullPage, PageContent, type ShownPage, type Token } from "./shown-page/shown-page";

/** The start page and the further-plant flow find species through the catalog without importing it (ADR 0003). */
export const SPECIES_LOOKUP = { search: searchSpecies, load: loadSpecies };

export type HandOver = {
  newSpecies: Species | null;
  setNewSpecies: (s: Species | null) => void;
  choose: (s: Species) => void;
  toTheCatalog: () => void;
  /** Opens the quick flow for a further plant (US-ONB-01, #896). */
  toAddPlant: () => void;
  /** A specimen was created for the chosen species: the app links it to its bought wish, if any (US-WUN-05). */
  onCreated: (specimen: Specimen) => void;
  /** Starts the way from a bought wish to its specimen (US-WUN-05). */
  startFromWish: (wish: WishToPlant) => void;
  /** The bought wish whose plant is on its way, and the way to drop its link (US-WUN-05); the create sheet names it. */
  wish?: WishToPlant | null;
  dropWish?: () => void;
  /** The catalog search starts with this text while a bought wish is on its way to the specimen (US-WUN-05). */
  searchStart?: string;
  /** The signed-in account: Entdecken keeps the cards of its stack on this device under it (US-ENT-01, US-ENT-12). */
  account?: string;
};

type Wiring = { api: string; token: Token; h: HandOver };

/**
 * The route of "Sammlung", of its species page (`page`) and of the page of a plant (its address decides, `usePlantPageId`): from 1024 px the species page is
 * in the pane of the area, beside the list it was chosen in (split view, DS-59), and all routes render the same element, so the
 * list keeps its state (scroll, loaded rows, search) while the pane changes. Below 1024 px the species page is a page of its
 * own and the list is not shown (SG-NAV-04). The plant, the wish and the device are pages of their own at every width (US-QS-32,
 * F-0163, US-EQU-01): the area shows them in place of the list, the loaded rows stay. An old address of their layers redirects
 * to the page and replaces the entry (`legacyPlantAddress`, `legacyWishAddress`, `legacyDeviceAddress`,
 * `legacyMilestonesAddress`, `legacyArchiveAddress`, `legacyComparisonAddress`, `legacySpeciesSheet`).
 */
function CollectionRoute(props: Wiring & { page: ShownPage | null }) {
  const { api, token, h } = props;
  const split = useIsLg();
  const { pathname, search } = useLocation();
  const legacy =
    legacyPlantAddress(pathname, search) ??
    legacyWishAddress(pathname, search) ??
    legacyDeviceAddress(pathname, search) ??
    legacyMilestonesAddress(pathname, search) ??
    legacyArchiveAddress(pathname, search) ??
    legacyComparisonAddress(pathname, search);
  if (legacy !== null) return <Navigate to={legacy} replace />;
  // The old address of the species layer names the scientific name: the page needs the id, read from the account (US-POK-09).
  const species = legacySpeciesSheet(pathname, search);
  if (species !== null) return <OldSpeciesSheet api={api} token={token} {...species} />;
  if (props.page && !split)
    return (
      <FullPage api={api} token={token} tab="collection" kind={props.page} onChoose={h.choose} />
    );
  const page = props.page ? (
    <PageContent
      api={api}
      token={token}
      tab="collection"
      kind={props.page}
      onChoose={h.choose}
      embedded
    />
  ) : undefined;
  return (
    <CollectionArea
      api={api}
      token={token}
      onSpeciesChoose={h.toTheCatalog}
      onAdd={h.toAddPlant}
      addPlant={{
        lookup: SPECIES_LOOKUP,
        species: h.newSpecies,
        onCreated: h.onCreated,
        onDismiss: () => h.setNewSpecies(null),
        ...(h.wish && h.dropWish ? { wish: { title: h.wish.title, onDrop: h.dropWish } } : {}),
      }}
      onCreateSpecimen={h.startFromWish}
      {...(page ? { page } : {})}
    />
  );
}

/** The route of "Entdecken" and of its species page, wired like `CollectionRoute`. */
function DiscoverRoute(props: Wiring & { page: ShownPage | null }) {
  const { api, token, h } = props;
  const split = useIsLg();
  if (props.page && !split)
    return (
      <FullPage api={api} token={token} tab="discover" kind={props.page} onChoose={h.choose} />
    );
  const page = props.page ? (
    <PageContent
      api={api}
      token={token}
      tab="discover"
      kind={props.page}
      onChoose={h.choose}
      embedded
    />
  ) : undefined;
  return (
    <DiscoverArea
      api={api}
      token={token}
      onChoose={h.choose}
      profileSection={careProfile(api, token)}
      profilePicture={catalogPicture(api, token)}
      {...(h.searchStart ? { searchStart: h.searchStart } : {})}
      {...(page ? { page } : {})}
      {...(h.account ? { account: h.account } : {})}
    />
  );
}

/** The route of the species page of each tab: the area of that tab, with the page beside its list. */
const TAB_ROUTE: Record<PageTab, (props: Wiring & { page: ShownPage | null }) => ReactElement> = {
  collection: CollectionRoute,
  discover: DiscoverRoute,
};

/** The catalog and the collection hand the chosen species over to each other (US-BES-02); the wishlist starts the way to the plant (US-WUN-05). */
export function handOverRoutes(api: string, token: Token, h: HandOver) {
  const wiring = { api, token, h };
  return [
    <Route
      key="collection"
      path={PATHS.collection}
      element={<CollectionRoute {...wiring} page={null} />}
    />,
    <Route
      key="discover"
      path={PATHS.discover}
      element={<DiscoverRoute {...wiring} page={null} />}
    />,
    ...PAGE_TABS.flatMap((tab) => {
      const Area = TAB_ROUTE[tab];
      // The species page and the details of a card ("Mehr") are pages of their tab: below 1024 px a page of their own, from
      // 1024 px the pane beside the list (US-QS-32, DS-59).
      return (["species", "card"] as const).map((kind) => (
        <Route
          key={`${kind}-${tab}`}
          path={pushedPagePattern(tab, kind)}
          element={<Area {...wiring} page={kind} />}
        />
      ));
    }),
    // The page of a plant is a page of the Sammlung at every width (FX-41.2); it renders the area's own element like the list.
    <Route
      key="plant"
      path={pushedPagePattern("collection", "plant")}
      element={<CollectionRoute {...wiring} page={null} />}
    />,
    // The archive is a page of the Sammlung at every width (US-BES-07, issue 1855); it renders the area's own element too.
    <Route
      key="archive"
      path={ARCHIVE_PATH}
      element={<CollectionRoute {...wiring} page={null} />}
    />,
    // The page of a wish is a page of the Sammlung at every width (F-0163); it renders the area's own element like the plant.
    <Route
      key="wish"
      path={pushedPagePattern("collection", "wish")}
      element={<CollectionRoute {...wiring} page={null} />}
    />,
    <Route
      key="device"
      path={pushedPagePattern("collection", "device")}
      element={<CollectionRoute {...wiring} page={null} />}
    />,
  ];
}
