import { LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { DistributionView } from "../../insights/distribution-view/distribution-view";
import { ArchivedList } from "../../archived/archived-list/archived-list";
import { ZONES_LAYER } from "../rows/zone-insight/zone-insight";
import { ARCHIVE_LAYER, type LayerProps } from "./layer-ids";
import table from "./plant-layers.de.json";

const t = texts(table);

/**
 * The archive, opened from the menu "Ansicht" (SG-HEAD-05). The entry stays in the menu while the archive is empty
 * (SG-HEAD-05), so the layer is always there and says what the archive is for (P-09). A restore keeps the layer open: the row
 * of the plant says "wiederhergestellt · Rückgängig" in its place for 8 s (SG-FEED-03, US-QS-32), also when it was the last one.
 */
function ArchiveLayer(props: LayerProps) {
  const restored = props.restoredHeld ?? [];
  return (
    <LayerSheet id={ARCHIVE_LAYER} title={t("archive.title")}>
      {props.archived.length === 0 && restored.length === 0 ? (
        <EmptyState title={t("archive.empty.title")} description={t("archive.empty.description")} />
      ) : (
        <ArchivedList
          entries={props.archived}
          held={restored}
          refusals={props.refusals ?? {}}
          onRestore={props.onRestore}
          {...(props.onUndoRestore ? { onUndo: props.onUndoRestore } : {})}
          onCatchDate={(e) => props.onArchivedCatchDate(e)}
          {...(props.onArchiveReason ? { onReason: props.onArchiveReason } : {})}
        />
      )}
    </LayerSheet>
  );
}

/**
 * The layers of the plants list: the light zones and the archive (US-QS-19). The plant itself is a page of the Sammlung since
 * FX-41.2 (`PlantPage`, `/collection/plant/<id>`), no layer.
 */
export function PlantLayers(props: LayerProps) {
  return (
    <>
      <LayerSheet id={ZONES_LAYER} title={t("zones.title")}>
        <div className="flex flex-col gap-3">
          <DistributionView distribution={props.distribution} />
          <GroupedList>
            <GroupedRow onClick={props.onManage} title={t("zones.manage")} />
          </GroupedList>
        </div>
      </LayerSheet>
      <ArchiveLayer {...props} />
    </>
  );
}
