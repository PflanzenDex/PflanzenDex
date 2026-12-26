import type { PokedexFilter, PokedexSort } from "@pflanzendex/core";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Button } from "@/shared/ui/button";
import { FILTER_LAYER, FilterPanel } from "../../pokedex-controls/pokedex-controls";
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

/** The layer of the browse: "Filter" with the sorting (US-POK-08, US-QS-22). */
export function BrowseLayers(props: {
  filter: PokedexFilter;
  sort: PokedexSort;
  poorKnown: boolean;
  onFilter: (filter: PokedexFilter) => void;
  onSort: (sort: PokedexSort) => void;
}) {
  return (
    <LayerSheet id={FILTER_LAYER} title={ui("filterTitle")} primaryAction={<Done />} editsStored>
      <FilterPanel
        filter={props.filter}
        sort={props.sort}
        poorKnown={props.poorKnown}
        onFilter={props.onFilter}
        onSort={props.onSort}
      />
    </LayerSheet>
  );
}
