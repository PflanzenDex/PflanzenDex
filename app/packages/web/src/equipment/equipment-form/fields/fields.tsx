import { useWatch, type Control } from "react-hook-form";
import {
  EQUIPMENT_LIMITS,
  EQUIPMENT_TYPES,
  EQUIPMENT_TYPE_LAMP,
  EQUIPMENT_TYPE_SUBSTRATE,
  zoneLabel,
} from "@pflanzendex/core";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/ui/form";
import { Field } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { DateField } from "@/shared/ui/input.date-field";
import { Select } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { TYPE_LABELS } from "../../labels";
import type { EquipmentFields } from "../../schemas";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../equipment.de.json";

const ui = texts(table);
const lockedHint = ui("form.typeLocked");
/** Substrate is no device: its components and their supply are on the page "Substrat" (US-SUB-01). */
const DEVICE_TYPES = EQUIPMENT_TYPES.filter((type) => type !== EQUIPMENT_TYPE_SUBSTRATE);

type FieldProps = { control: Control<EquipmentFields> };

export function TextField(props: {
  control: Control<EquipmentFields>;
  name: "name" | "manufacturer" | "model" | "productId" | "priceEur";
  label: string;
  max?: number;
  hint?: string;
  inputMode?: "decimal";
  grouped?: true;
  optional?: boolean;
  suffix?: string;
}) {
  return (
    <Field
      control={props.control}
      name={props.name}
      label={props.label}
      description={props.hint}
      optional={props.optional}
      suffix={props.suffix}
    >
      {(field) => (
        <Input
          {...field}
          autoComplete="off"
          {...(props.max ? { maxLength: props.max } : {})}
          {...(props.inputMode ? { inputMode: props.inputMode } : {})}
          grouped={props.grouped === true}
        />
      )}
    </Field>
  );
}

/** A lamp belongs to exactly one light zone, chosen from the list (US-EQU-02); no other type has one. */
export function ZoneField(props: {
  control: Control<EquipmentFields>;
  zones: readonly { zoneId: string; name: string }[];
}) {
  const type = useWatch({ control: props.control, name: "type" });
  if (type !== EQUIPMENT_TYPE_LAMP) return null;
  return (
    <FormField
      control={props.control}
      name="lightZoneId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{ui("lamp.zone")}</FormLabel>
          <FormControl>
            <Select {...field}>
              <option value="">{ui("field.choose")}</option>
              {props.zones.map((z) => (
                <option key={z.zoneId} value={z.zoneId}>
                  {zoneLabel(z.name)}
                </option>
              ))}
            </Select>
          </FormControl>
          <FormDescription>{ui("field.zoneHint")}</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/**
 * Art and name. The kind of a recorded piece stays (a change of it would move its zone, size and state between kinds): the
 * form of a change shows it, disabled, with the reason (US-QS-32).
 */
export function RequiredFields({
  control,
  lockedType = false,
}: FieldProps & { lockedType?: boolean }) {
  return (
    <>
      <FormField
        control={control}
        name="type"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{ui("field.type")}</FormLabel>
            <FormControl>
              <Select {...field} disabled={lockedType}>
                <option value="">{ui("field.choose")}</option>
                {DEVICE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </FormControl>
            {lockedType ? <FormDescription>{lockedHint}</FormDescription> : null}
            <FormMessage />
          </FormItem>
        )}
      />
      <TextField
        control={control}
        name="name"
        label={ui("field.name")}
        max={EQUIPMENT_LIMITS.name.max}
        hint={ui("field.nameHint")}
      />
    </>
  );
}

/** The fields behind "Mehr Angaben"; one of them holding a value or a refusal opens the group (US-QS-24, issue 1032). */
export const OPTIONAL_FIELDS = [
  "manufacturer",
  "model",
  "productId",
  "priceEur",
  "boughtAt",
  "note",
] as const satisfies readonly (keyof EquipmentFields)[];

export function OptionalFields({ control }: FieldProps) {
  return (
    <>
      <TextField
        control={control}
        name="manufacturer"
        label={ui("field.manufacturer")}
        optional
        max={EQUIPMENT_LIMITS.manufacturer.max}
      />
      <TextField
        control={control}
        name="model"
        label={ui("field.model")}
        optional
        max={EQUIPMENT_LIMITS.model.max}
      />
      <TextField
        control={control}
        name="productId"
        label={ui("field.productId")}
        optional
        max={EQUIPMENT_LIMITS.productId.max}
        hint={ui("field.productIdHint")}
      />
      <TextField
        control={control}
        name="priceEur"
        label={ui("field.price")}
        optional
        suffix="€"
        inputMode="decimal"
        grouped
      />
      <Field control={control} name="boughtAt" label={ui("field.boughtAt")} optional>
        {(field) => <DateField {...field} />}
      </Field>
      <Field control={control} name="note" label={ui("field.note")} optional>
        {(field) => <Textarea {...field} rows={3} maxLength={EQUIPMENT_LIMITS.note.max} />}
      </Field>
    </>
  );
}
