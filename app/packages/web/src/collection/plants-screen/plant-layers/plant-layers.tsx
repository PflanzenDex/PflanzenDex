import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { DistributionView } from "../../insights/distribution-view/distribution-view";
import { ArchivedList } from "../../archived/archived-list/archived-list";
import { ZONES_LAYER } from "../rows/zone-insight/zone-insight";
import { ARCHIVE_LAYER, type LayerProps } from "./layer-ids";
import table from "./plant-layers.de.json";

const t = texts(table);

function ArchiveLayer(props: LayerProps) {
  const { closeLayer } = useLayer(ARCHIVE_LAYER);
  return (
    <LayerSheet id={ARCHIVE_LAYER} title={t("archive.title")}>
      <ArchivedList
        entries={props.archived}
        onRestore={(e) => {
          closeLayer();
          props.onRestore(e);
        }}
        onCatchDate={(e) => props.onArchivedCatchDate(e)}
      />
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
      {props.archived.length > 0 ? <ArchiveLayer {...props} /> : null}
    </>
  );
}
