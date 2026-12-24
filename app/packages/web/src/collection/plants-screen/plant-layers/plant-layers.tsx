import { LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { texts } from "@/shared/lib/text-rules/texts";
import { DistributionView } from "../../insights/distribution-view/distribution-view";
import { ZONES_LAYER } from "../rows/zone-insight/zone-insight";
import { type LayerProps } from "./layer-ids";
import table from "./plant-layers.de.json";

const t = texts(table);

/**
 * The layer of the plants list: the light zones (US-QS-19). The plant itself is a page of the Sammlung since FX-41.2
 * (`PlantPage`, `/collection/plant/<id>`) and the archive a page too (`ArchivePage`, `/collection/archive`, issue 1855).
 */
export function PlantLayers(props: LayerProps) {
  return (
    <LayerSheet id={ZONES_LAYER} title={t("zones.title")}>
      <Stack>
        <DistributionView distribution={props.distribution} />
        <GroupedList>
          <GroupedRow onClick={props.onManage} title={t("zones.manage")} />
        </GroupedList>
      </Stack>
    </LayerSheet>
  );
}
