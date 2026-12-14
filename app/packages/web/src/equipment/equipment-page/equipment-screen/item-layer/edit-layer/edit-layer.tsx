import { useSearchParams } from "react-router";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import { EquipmentForm } from "../../../../equipment-form/equipment-form";
import type { EquipmentData, EquipmentRow } from "../../../../equipment-api";
import table from "../../../../equipment.de.json";
import type { useUpdate } from "../../use-change/use-update";
import { EDIT_PREFIX } from "../item-actions/item-actions";

const t = texts(table);

function EditSheet(props: {
  sheet: string;
  item: EquipmentRow;
  zones: EquipmentData["zones"]["zones"];
  update: ReturnType<typeof useUpdate>;
}) {
  const { item, update } = props;
  const { closeLayer } = useLayer(props.sheet);
  return (
    <LayerSheet id={props.sheet} title={t("layers.edit")} editsStored>
      <EquipmentForm
        edit={item}
        zones={props.zones}
        running={update.write.running}
        message={null}
        error={update.write.error}
        onSend={async (input) => {
          const saved = await update.send(item.id, input);
          // The saved change closes the form; the record behind it shows what was saved (SG-FEED-01).
          if (saved) closeLayer();
          return saved;
        }}
      />
    </LayerSheet>
  );
}

/**
 * The form of a record that "Bearbeiten" opens (US-QS-32, Q-102): the form of "Neues Gerät", filled with what is stored,
 * for every kind. The layer exists only while `?sheet=edit-<id>` is open.
 */
export function EditLayer(props: { data: EquipmentData; update: ReturnType<typeof useUpdate> }) {
  const sheet = useSearchParams()[0].get("sheet") ?? "";
  const item = sheet.startsWith(EDIT_PREFIX)
    ? props.data.items.find((i) => EDIT_PREFIX + i.id === sheet)
    : undefined;
  if (!item) return null;
  return (
    <EditSheet sheet={sheet} item={item} zones={props.data.zones.zones} update={props.update} />
  );
}
