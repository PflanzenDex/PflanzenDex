import { EquipmentForm } from "../../../../equipment-form/equipment-form";
import type { EquipmentData } from "../../../../equipment-api";
import type { useRecord } from "../../use-record/use-record";

/**
 * The form inside the layer "Neues Gerät" (US-EQU-01): always blank, or filled from a wish or a list (`record.prefill`). The
 * form of a stored record is the layer "Bearbeiten" of its page (`EditLayer`, US-QS-32). A refusal stays in the form, at its
 * field (P-10).
 */
export function NewForm(props: {
  zones: EquipmentData["zones"]["zones"];
  record: ReturnType<typeof useRecord>;
}) {
  const { record } = props;
  return (
    <EquipmentForm
      prefill={record.prefill}
      zones={props.zones}
      running={record.write.running}
      message={null}
      error={record.write.error}
      onSend={record.send}
    />
  );
}
