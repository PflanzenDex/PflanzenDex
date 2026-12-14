import type { ReactElement } from "react";
import { Navigate, Route, useLocation, useParams } from "react-router";
import type { Species, Specimen } from "@pflanzendex/core";
import { loadSpecies, searchSpecies, SpeciesPage } from "@/catalog";
import type { WishToPlant } from "@/wishlist";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { CollectionArea, DiscoverArea } from "../../area-parts/lazy-areas";
import {
  PATHS,
  legacyDeviceAddress,
  legacyPlantAddress,
  legacyWishAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import {
  PAGE_ID,
  PAGE_TABS,
  pushedPagePattern,
  type PageTab,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { careProfile } from "./care-profile/care-profile";

/** The start page and the further-plant flow find species through the catalog without importing it (ADR 0003). */
export const SPECIES_LOOKUP = { search: searchSpecies, load: loadSpecies };
type Token = () => Promise<string | undefined>;

/** The species page of the address, as a page of its own or, from 1024 px, in the pane beside the list of its tab (`embedded`). */
function SpeciesProfile(props: {
  api: string;
  token: Token;
  tab: PageTab;
  onChoose: (s: Species) => void;
  embedded: boolean;
}) {
  const id = useParams()[PAGE_ID];
  const { tab, embedded, ...page } = props;
  return (
    <SpeciesPage
      {...page}
      key={id}
      openId={id ?? null}
      tab={tab}
      embedded={embedded}
      profileSection={careProfile(props.api, props.token)}
    />
  );
}

/**
 * The species page below 1024 px, pushed in the stack of the tab it was opened from (US-QS-32, SG-NAV-08): a page of its own,
 * the one thing in its frame. The id comes from the address (US-POK-09); the tab names the chevron.
 */
function FullSpeciesPage(props: {
  api: string;
  token: Token;
  tab: PageTab;
  onChoose: (s: Species) => void;
}) {
  // The profile has layers of its own (the catalog's "Art vorschlagen"), so it has a frame too (US-QS-15). It is one
  // screen like "Entdecken" (US-QS-21): the frame takes the viewport and the facts scroll inside themselves at most.
  return (
    <LayerHost className="min-h-0">
      <SpeciesProfile {...props} embedded={false} />
    </LayerHost>
  );
}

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
};

type Wiring = { api: string; token: Token; h: HandOver; open: (id: string) => void };

/**
 * The route of "Sammlung", of its species page (`page`) and of the page of a plant (its address decides, `usePlantPageId`): from 1024 px the species page is
 * in the pane of the area, beside the list it was chosen in (split view, DS-59), and all routes render the same element, so the
 * list keeps its state (scroll, loaded rows, search) while the pane changes. Below 1024 px the species page is a page of its
 * own and the list is not shown (SG-NAV-04). The plant, the wish and the device are pages of their own at every width (US-QS-32,
 * F-0163, US-EQU-01): the area shows them in place of the list, the loaded rows stay. An old address of their layers redirects
 * to the page and replaces the entry (`legacyPlantAddress`, `legacyWishAddress`, `legacyDeviceAddress`).
 */
function CollectionRoute(props: Wiring & { page: boolean }) {
  const { api, token, h, open } = props;
  const split = useIsLg();
  const { pathname, search } = useLocation();
  const legacy =
    legacyPlantAddress(pathname, search) ??
    legacyWishAddress(pathname, search) ??
    legacyDeviceAddress(pathname, search);
  if (legacy !== null) return <Navigate to={legacy} replace />;
  if (props.page && !split)
    return <FullSpeciesPage api={api} token={token} tab="collection" onChoose={h.choose} />;
  const page = props.page ? (
    <SpeciesProfile api={api} token={token} tab="collection" onChoose={h.choose} embedded />
  ) : undefined;
  return (
    <CollectionArea
      api={api}
      token={token}
      onSpeciesChoose={h.toTheCatalog}
      onAdd={h.toAddPlant}
      addPlant={{
        lookup: SPECIES_LOOKUP,
        onMore: h.choose,
        species: h.newSpecies,
        onCreated: h.onCreated,
        onDismiss: () => h.setNewSpecies(null),
        ...(h.wish && h.dropWish ? { wish: { title: h.wish.title, onDrop: h.dropWish } } : {}),
      }}
      onOpenSpecies={open}
      onCreateSpecimen={h.startFromWish}
      {...(page ? { page } : {})}
    />
  );
}

/** The route of "Entdecken" and of its species page, wired like `CollectionRoute`. */
function DiscoverRoute(props: Wiring & { page: boolean }) {
  const { api, token, h } = props;
  const split = useIsLg();
  if (props.page && !split)
    return <FullSpeciesPage api={api} token={token} tab="discover" onChoose={h.choose} />;
  const page = props.page ? (
    <SpeciesProfile api={api} token={token} tab="discover" onChoose={h.choose} embedded />
  ) : undefined;
  return (
    <DiscoverArea
      api={api}
      token={token}
      onChoose={h.choose}
      profileSection={careProfile(api, token)}
      {...(h.searchStart ? { searchStart: h.searchStart } : {})}
      {...(page ? { page } : {})}
    />
  );
}

/** The route of the species page of each tab: the area of that tab, with the page beside its list. */
const TAB_ROUTE: Record<PageTab, (props: Wiring & { page: boolean }) => ReactElement> = {
  collection: CollectionRoute,
  discover: DiscoverRoute,
};

/** The catalog and the collection hand the chosen species over to each other (US-BES-02); the wishlist starts the way to the plant (US-WUN-05). */
export function handOverRoutes(api: string, token: Token, h: HandOver, open: (id: string) => void) {
  const wiring = { api, token, h, open };
  return [
    <Route
      key="collection"
      path={PATHS.collection}
      element={<CollectionRoute {...wiring} page={false} />}
    />,
    <Route
      key="discover"
      path={PATHS.discover}
      element={<DiscoverRoute {...wiring} page={false} />}
    />,
    ...PAGE_TABS.map((tab) => {
      const Area = TAB_ROUTE[tab];
      return (
        <Route
          key={`species-${tab}`}
          path={pushedPagePattern(tab, "species")}
          element={<Area {...wiring} page />}
        />
      );
    }),
    // The page of a plant is a page of the Sammlung at every width (FX-41.2); it renders the area's own element like the list.
    <Route
      key="plant"
      path={pushedPagePattern("collection", "plant")}
      element={<CollectionRoute {...wiring} page={false} />}
    />,
    // The page of a wish is a page of the Sammlung at every width (F-0163); it renders the area's own element like the plant.
    <Route
      key="wish"
      path={pushedPagePattern("collection", "wish")}
      element={<CollectionRoute {...wiring} page={false} />}
    />,
    <Route
      key="device"
      path={pushedPagePattern("collection", "device")}
      element={<CollectionRoute {...wiring} page={false} />}
    />,
  ];
}
