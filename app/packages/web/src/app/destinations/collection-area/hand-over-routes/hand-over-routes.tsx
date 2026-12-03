import { Route, useParams } from "react-router";
import type { Species, Specimen } from "@pflanzendex/core";
import { CareProfileSection, CareProfileSectionSkeleton } from "@/collection";
import { loadSpecies, searchSpecies, SpeciesPage } from "@/catalog";
import type { WishToPlant } from "@/wishlist";
import { AddPlant } from "@/app/flows";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { AreaSection } from "../../area-parts/area-section/area-section";
import { texts } from "@/shared/lib/text-rules/texts";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import table from "./hand-over-routes.de.json";

const t = texts(table);
import { CollectionArea, DiscoverArea } from "../../area-parts/lazy-areas";
import { ADD_PLANT_PATH, PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import {
  PAGE_ID,
  PAGE_TABS,
  pushedPagePattern,
  type PageTab,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";

/** The start page and the further-plant flow find species through the catalog without importing it (ADR 0003). */
export const SPECIES_LOOKUP = { search: searchSpecies, load: loadSpecies };
type Token = () => Promise<string | undefined>;

/** My care profile is a section of the species profile (US-BES-09, US-QS-14); the app wires `collection` into `catalog`. */
const careProfile = (api: string, token: Token) =>
  function CareProfile(species: Species) {
    return (
      <AreaSection
        anchor="pflegeprofil"
        title={t("careProfile.title")}
        skeleton={
          <DelayedSkeleton>
            <CareProfileSectionSkeleton label={t("careProfile.loading")} />
          </DelayedSkeleton>
        }
      >
        <CareProfileSection api={api} token={token} speciesId={species.id} />
      </AreaSection>
    );
  };

/**
 * The species page is pushed in the stack of the tab it was opened from (US-QS-32, SG-NAV-08): `/collection/species/:id` and
 * `/discover/species/:id`, one route per tab. The id comes from the address (US-POK-09); the tab names the chevron.
 */
function SpeciesProfileRoute(props: {
  api: string;
  token: Token;
  tab: PageTab;
  onChoose: (s: Species) => void;
}) {
  const id = useParams()[PAGE_ID];
  const { tab, ...page } = props;
  // The profile has layers of its own (the catalog's "Art vorschlagen"), so it has a frame too (US-QS-15). It is one
  // screen like "Entdecken" (US-QS-21): the frame takes the viewport and the facts scroll inside themselves at most.
  return (
    <LayerHost className="min-h-0" data-fit-screen="" data-fit-fill="">
      <SpeciesPage
        {...page}
        openId={id ?? null}
        tab={tab}
        profileSection={careProfile(props.api, props.token)}
      />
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
  /** The catalog search starts with this text while a bought wish is on its way to the specimen (US-WUN-05). */
  searchStart?: string;
};

/** The catalog and the collection hand the chosen species over to each other (US-BES-02); the wishlist starts the way to the plant (US-WUN-05). */
export function handOverRoutes(api: string, token: Token, h: HandOver, open: (id: string) => void) {
  return [
    <Route
      key="add-plant"
      path={ADD_PLANT_PATH}
      element={
        <AddPlant
          lookup={SPECIES_LOOKUP}
          api={api}
          token={token}
          onCatalog={h.toTheCatalog}
          onMore={h.choose}
        />
      }
    />,
    <Route
      key="collection"
      path={PATHS.collection}
      element={
        <CollectionArea
          api={api}
          token={token}
          newSpecies={h.newSpecies}
          onSpeciesChoose={h.toTheCatalog}
          onAdd={h.toAddPlant}
          onCompleted={h.onCreated}
          onOpenSpecies={open}
          onCreateSpecimen={h.startFromWish}
        />
      }
    />,
    <Route
      key="discover"
      path={PATHS.discover}
      element={
        <DiscoverArea
          api={api}
          token={token}
          onChoose={h.choose}
          profileSection={careProfile(api, token)}
          {...(h.searchStart ? { searchStart: h.searchStart } : {})}
        />
      }
    />,
    ...PAGE_TABS.map((tab) => (
      <Route
        key={`species-${tab}`}
        path={pushedPagePattern(tab, "species")}
        element={<SpeciesProfileRoute api={api} token={token} tab={tab} onChoose={h.choose} />}
      />
    )),
  ];
}
