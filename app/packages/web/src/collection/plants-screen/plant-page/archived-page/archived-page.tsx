import { Suspense } from "react";
import type { ArchivedEntry } from "@pflanzendex/core";
import { useShownInWalk, type Walk } from "@/shared/patterns/navigation/walk/use-walk";
import { texts } from "@/shared/lib/text-rules/texts";
import { ArchivedPlantPage } from "../../../archived/archived-plant/archived-plant";
import { titleOf } from "../../../archived/archived-name";
import { barActions } from "../plant-page.walk";
import type { LayerProps } from "../../plant-layers/layer-ids";
import plantLayers from "../../plant-layers/plant-layers.de.json";
import { PlantSlotSkeleton } from "../../plant-layers/plant-layer/plant-layer.skeleton";
import { useArchiveBack } from "../use-archive-back";

const layers = texts(plantLayers);

/** What the page of a plant needs to show an archived plant (US-QS-32, F-0128): the archive, the writes on its plants and their refusals. */
export type ArchivePageProps = {
  [
    K in
      | "archived"
      | "restoredHeld"
      | "refusals"
      | "onRestore"
      | "onArchivedCatchDate"
      | "onArchiveReason"
      | "photoAccess"
      | "slots"
  ]?: LayerProps[K] | undefined;
};

/**
 * The archived plant an address names (`/collection/plant/<id>`), if any: an entry of the archive, or one that was restored a
 * moment ago and stays in its place for the undo window, so the page does not turn into a read of its card while it leaves.
 */
export function archivedEntryOf(props: ArchivePageProps, id: string): ArchivedEntry | undefined {
  return (
    props.archived?.find((e) => e.id === id) ?? props.restoredHeld?.find((h) => h.key === id)?.item
  );
}

/**
 * The page of an archived plant at the address of a plant (US-QS-32, F-0128, owner answer Q-85): it is read from the archive list
 * that the collection loaded, so no card of an active plant is asked for (the card route answers 404 for it). "Fangdatum
 * ändern" and "Grund angeben" are there when the screen wires them; a restore leaves for the Archiv layer. Its photo is read through
 * `photoAccess` and its history is the part the app wires as `slots.archivedHistory` (US-QS-32, issue 1912).
 */
export function ArchivedPage(props: ArchivePageProps & { entry: ArchivedEntry; walk: Walk }) {
  const { entry, walk, onRestore, onArchivedCatchDate, onArchiveReason } = props;
  const history = props.slots?.archivedHistory;
  const onBack = useArchiveBack();
  const index = Math.max(0, props.archived?.findIndex((e) => e.id === entry.id) ?? 0);
  const steps = barActions(undefined, walk)?.[0];
  useShownInWalk(walk, titleOf(entry));
  return (
    <ArchivedPlantPage
      entry={entry}
      steps={steps}
      onBack={onBack}
      refusal={props.refusals?.[entry.id]}
      onRestore={() => (onRestore ? onRestore(entry, index) : Promise.resolve(false))}
      onCatchDate={onArchivedCatchDate ? () => onArchivedCatchDate(entry) : undefined}
      onReason={onArchiveReason ? (reason) => onArchiveReason(entry, reason) : undefined}
      access={props.photoAccess}
      history={
        history ? (
          <Suspense fallback={<PlantSlotSkeleton part="history" label={layers("slot.loading")} />}>
            {history(entry)}
          </Suspense>
        ) : undefined
      }
    />
  );
}
