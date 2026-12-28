import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import type { SaveTap } from "../../../../../shared/data";
import { EquipmentForm } from "../../../../equipment-form/equipment-form";
import type { ChangeInput } from "../../../../equipment-form/row-fields";
import type { EquipmentData, EquipmentRow } from "../../../../equipment-api";
import table from "../../../../equipment.de.json";
import { EDIT_LAYER } from "../../tiles/equipment-tiles/equipment-tiles";
import type { useUpdate } from "../../use-change/use-update";

const t = texts(table);

/**
 * The form of "Bearbeiten" as a layer above the page of a device (`?sheet=edit`, US-EQU-01, US-QS-32, Q-102): the stored record
 * fills it, the kind is fixed, and the saved change closes it, so the page behind it shows what was saved (SG-FEED-01). It is
 * never the blank "Neues Gerät" (`?sheet=new`). Back and Escape lead to the page of the device. A refusal stays in the form, at
 * its field (P-10).
 */
export function EditLayer(props: {
  item: EquipmentRow;
  zones: EquipmentData["zones"]["zones"];
  update: ReturnType<typeof useUpdate>;
}) {
  const { item, update } = props;
  const { closeLayer } = useLayer(EDIT_LAYER);
  const send = async (input: ChangeInput, tap: SaveTap) => {
    const saved = await update.send(item.id, input, tap.onBuffered);
    if (saved && tap.stays()) closeLayer();
    return saved;
  };
  return (
    <LayerSheet id={EDIT_LAYER} title={t("layers.edit")} editsStored>
      <EquipmentForm
        edit={item}
        zones={props.zones}
        running={update.write.running}
        message={null}
        error={update.write.error}
        onSend={send}
      />
    </LayerSheet>
  );
}
