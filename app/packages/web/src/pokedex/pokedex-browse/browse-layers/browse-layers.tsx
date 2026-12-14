import type { CaughtSpecies, PokedexFilter, PokedexSort } from "@pflanzendex/core";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Button } from "@/shared/ui/button";
import { germanNameOf } from "@/shared/species-name/species-name";
import { speciesLayerId } from "../../pokedex-cards/pokedex-cards";
import { FILTER_LAYER, FilterPanel } from "../../pokedex-controls/pokedex-controls";
import {
  SpeciesDetail,
  SpeciesProfileAction,
  type PlantsSource,
} from "../../pokedex-detail/pokedex-detail";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../pokedex-page/pokedex-page.de.json";

const ui = texts(table);

/** "Fertig" in the top bar of the layer "Filter": the choice is already made, so it only closes the layer (as in the catalog). */
function Done() {
  const { closeLayer } = useLayer(FILTER_LAYER);
  return (
    <Button type="button" onClick={closeLayer}>
      {ui("filterDone")}
    </Button>
  );
}

/** The layers of the browse: "Filter" with the sorting, and the details of the chosen species (US-POK-09, US-QS-22). */
export function BrowseLayers(props: {
  filter: PokedexFilter;
  sort: PokedexSort;
  poorKnown: boolean;
  onFilter: (filter: PokedexFilter) => void;
  onSort: (sort: PokedexSort) => void;
  chosen: CaughtSpecies | undefined;
  onOpenSpecies: ((id: string) => void) | undefined;
  /** Where "Deine Pflanzen" of the species layer reads its plant from (US-QS-32, F-0218). */
  plants: PlantsSource | undefined;
}) {
  const { chosen } = props;
  return (
    <>
      <LayerSheet id={FILTER_LAYER} title={ui("filterTitle")} primaryAction={<Done />} editsStored>
        <FilterPanel
          filter={props.filter}
          sort={props.sort}
          poorKnown={props.poorKnown}
          onFilter={props.onFilter}
          onSort={props.onSort}
        />
      </LayerSheet>
      {chosen ? (
        <SpeciesLayer species={chosen} onOpenSpecies={props.onOpenSpecies} plants={props.plants} />
      ) : null}
    </>
  );
}

/** The layer of one species: its details scroll, "Zum Artprofil" stays below them when the profile is wired. */
function SpeciesLayer(props: {
  species: CaughtSpecies;
  onOpenSpecies: ((id: string) => void) | undefined;
  plants: PlantsSource | undefined;
}) {
  const { species, onOpenSpecies, plants } = props;
  return (
    <LayerSheet
      id={speciesLayerId(species.species)}
      title={germanNameOf(species.species, species.germanName) ?? species.species}
      primaryAction={
        onOpenSpecies ? (
          <SpeciesProfileAction speciesId={species.speciesId} onOpen={onOpenSpecies} />
        ) : undefined
      }
    >
      <SpeciesDetail species={species} {...(plants ? { plants } : {})} />
    </LayerSheet>
  );
}
