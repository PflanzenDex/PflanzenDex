import type { Control } from "react-hook-form";
import { Field } from "@/shared/ui/field";
import { Select } from "@/shared/ui/select";
import { texts } from "@/shared/lib/text-rules/texts";
import { STATUS_LABELS } from "../../labels";
import table from "../../equipment.de.json";
import type { EquipmentFields } from "../../schemas";

const t = texts(table);

/**
 * The state of a device in the form of a change (US-QS-32): working, defective or retired, in that order, "Ausgemustert" last
 * (Q-103). A consumable has no state and shows no field (DM-EQU-01).
 */
export function StatusField({ control }: { control: Control<EquipmentFields> }) {
  return (
    <Field control={control} name="status" label={t("lamp.state")}>
      {(field) => (
        <Select {...field}>
          <option value="active">{STATUS_LABELS.active}</option>
          <option value="defective">{STATUS_LABELS.defective}</option>
          <option value="retired">{STATUS_LABELS.retired}</option>
        </Select>
      )}
    </Field>
  );
}
