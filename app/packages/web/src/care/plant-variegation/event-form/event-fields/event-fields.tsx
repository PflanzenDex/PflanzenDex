import { type Control } from "react-hook-form";
import { VARIEGATION_EVENT_TYPES, VARIEGATION_LIMITS } from "@pflanzendex/core";
import { Field } from "@/shared/ui/field";
import { DateField } from "@/shared/ui/input.date-field";
import { Select } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { texts } from "@/shared/lib/text-rules/texts";
import { VARIEGATION_TYPE_NAME } from "../../../shared/text";
import table from "../../plant-variegation.de.json";
import type { EventFields as Fields } from "../event-schema";

const t = texts(table);

/** Type, date (today at the latest) and leaf note of an event (US-VAR-07). */
export function EventFields(props: { control: Control<Fields>; today: string }) {
  return (
    <>
      <Field control={props.control} name="type" label={t("form.type")}>
        {(field) => (
          <Select {...field}>
            <option value="">{t("form.typeChoose")}</option>
            {VARIEGATION_EVENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {VARIEGATION_TYPE_NAME[type]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field control={props.control} name="date" label={t("form.date")}>
        {(field) => <DateField {...field} max={props.today} />}
      </Field>
      <Field control={props.control} name="note" label={t("form.note")} optional>
        {(field) => <Textarea {...field} rows={2} maxLength={VARIEGATION_LIMITS.note.max} />}
      </Field>
    </>
  );
}
