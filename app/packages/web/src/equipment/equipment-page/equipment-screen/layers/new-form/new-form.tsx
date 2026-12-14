import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { EquipmentForm } from "../../../../equipment-form/equipment-form";
import type { EquipmentData } from "../../../../equipment-api";
import type { ChangeInput } from "../../../../equipment-form/row-fields";
import { NEW_LAYER } from "../../tiles/equipment-tiles/equipment-tiles";
import type { useRecord } from "../../use-record/use-record";
import type { useUpdate } from "../../use-change/use-update";

/**
 * The form inside the layer "Neues Gerät" (US-EQU-01). With a record in `record.editing` it is the form of "Bearbeiten"
 * instead (US-QS-32, Q-102): the stored record fills it and the saved change closes the layer, so the record layer behind it
 * shows what was saved. A refusal stays in the form, at its field (P-10).
 */
export function NewForm(props: {
  zones: EquipmentData["zones"]["zones"];
  record: ReturnType<typeof useRecord>;
  update: ReturnType<typeof useUpdate>;
}) {
  const { record, update } = props;
  const { editing } = record;
  const { closeLayer } = useLayer(NEW_LAYER);
  const send = async (input: ChangeInput) => {
    if (!editing) return record.send(input);
    const saved = await update.send(editing.id, input);
    if (saved) closeLayer();
    return saved;
  };
  const write = editing ? update.write : record.write;
  return (
    <EquipmentForm
      {...(editing ? { edit: editing } : { prefill: record.prefill })}
      zones={props.zones}
      running={write.running}
      message={null}
      error={write.error}
      onSend={send}
    />
  );
}
