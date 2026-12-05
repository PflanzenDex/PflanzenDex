import { useState } from "react";
import type { Species, Specimen } from "@pflanzendex/core";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useSay } from "@/shared/platform/announcer/use-say";
import { NEW_PLANT_LAYER } from "../../../shared/patterns/navigation/navigation/navigation";
import { useKeptSpecies, useLanding, useWhenLeft } from "./add-plant.landing";
import { Flow, type FlowProps } from "./add-plant.flow";
import { LongForm, type Carried } from "./add-plant.long-form";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./add-plant.de.json";

const ui = texts(table);

interface Props extends FlowProps {
  /** The species that the long form is for (from "Mehr Angaben", the catalog or a bought wish); `null`: the quick flow. */
  species?: Species | null;
  /** The long form saved a specimen: the app links it to its bought wish (US-WUN-05) and drops `species`. */
  onCreated?: (specimen: Specimen) => void;
  /** The sheet was left without a plant: the app drops `species`. */
  onDismiss?: () => void;
  /** The bought wish whose plant the long form creates: the sheet names it and lets the keeper drop the link (US-WUN-05, P-10). */
  wish?: { title: string; onDrop: () => void };
}

/**
 * A further plant (US-ONB-01, US-QS-32): a modal sheet at full height, not a page (SG-SHEET-02, SG-SHEET-09). The same two
 * steps as the first plant (species, then save with a changeable light need); "Abbrechen" at the leading edge of its bar,
 * "Weiter" and then "Anlegen" at the trailing edge. The place of the last plant is suggested with its light, never stored
 * unseen (P-10). "Mehr Angaben", the catalog and the way from a bought wish give the sheet a species (`species`): its content
 * is then the long form for it (`CreatePlant`), in the same sheet and with the same bar. After the save the sheet closes with
 * no question, the live region says what was saved, and the page of the new plant opens.
 */
export function AddPlant(props: Props) {
  const { open, closeLayer } = useLayer(NEW_PLANT_LAYER);
  const say = useSay();
  const land = useLanding(open, closeLayer);
  // The long form stays on screen while the sheet leaves, although the app has dropped its species: no flash of the quick flow.
  const species = useKeptSpecies(props.species ?? null, open);
  const [carried, setCarried] = useState<Carried | null>(null);
  useWhenLeft(open, () => {
    setCarried(null);
    props.onDismiss?.();
  });
  const created = (plant: { id: string; name: string }) => {
    say(ui("created", { name: plant.name }));
    land(plant.id);
  };
  return (
    <LayerSheet id={NEW_PLANT_LAYER} title={ui("title")} fullHeight>
      {species ? (
        <LongForm
          species={species}
          api={props.api}
          token={props.token}
          carried={carried}
          wish={props.wish}
          onCreated={(specimen) => {
            // The long form said the result to the live region itself (`useCreate`), so it is not said twice.
            props.onCreated?.(specimen);
            land(specimen.id);
          }}
        />
      ) : (
        <Flow
          {...props}
          onCreated={created}
          onCarry={(speciesId, start) => setCarried({ speciesId, start })}
        />
      )}
    </LayerSheet>
  );
}
