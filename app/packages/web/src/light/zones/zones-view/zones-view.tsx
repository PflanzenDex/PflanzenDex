import { useId } from "react";
import type { Control } from "react-hook-form";
import { Form, FormField, FormRoot } from "@/shared/ui/form";
import { SwitchRow } from "@/shared/lists/switch-row/switch-row";
import { FormMoreFields } from "@/shared/ui/form.more-fields";
import { Field } from "@/shared/ui/field";
import type { ApiError, LightZone } from "../../shared/light-api/light-api";
import { SaveBar, useSaveForm } from "../../shared/ui/form/form";
import { FormNotices } from "@/shared/patterns/elements/form-notices/form-notices";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Input, TextField } from "@/shared/ui/input";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  NAME_MAX,
  ZONE_REFUSABLE,
  toZoneInput,
  zoneSchema,
  type ZoneFields,
} from "../../shared/schemas";
import { texts } from "@/shared/lib/text-rules/texts";
import { groupNumber } from "@/shared/lib/text-rules/typed-number";
import table from "../../light.de.json";

const ui = texts(table);

/**
 * What a zone is made of. The form never sends `sortOrder` (`null`): the place of a zone follows its lux ceiling, which the
 * operation decides (Q-123). Only the undo of a delete sends the old place again.
 */
export interface ZoneInput {
  name: string;
  luxCeiling: number;
  ppfd: number | null;
  sortOrder: number | null;
  /** Daylight is enough in this zone, so it needs no lamp (US-LIC-06). */
  daylight: boolean;
}

/** `clearNote` removes the form's refusal: a key conflict of a new zone carries a dismiss that calls it (US-QS-03). */
type Save = (e: ZoneInput, clearNote: () => void) => Promise<ApiError | null>;

/** A whole number that reaches the thousands, typed on the digit keys and shown grouped (SG-FMT-02). */
const NUMERIC = { inputMode: "numeric", grouped: true, autoComplete: "off" } as const;

/** The first values of the zone form: the zone's own values, or empty fields for a new zone. */
function zoneDefaults(z: LightZone | undefined): ZoneFields {
  return {
    name: z?.name ?? "",
    luxCeiling: z ? groupNumber(String(z.luxCeiling)) : "",
    ppfd: z?.ppfd == null ? "" : groupNumber(String(z.ppfd)),
    daylight: z?.daylight ?? false,
  };
}

/**
 * "Tageslicht reicht" (US-LIC-06, Q-103): a switch in the form. The form has its own bar, so the mark applies with "Sichern",
 * together with the other fields; the row writes nothing at once and needs no network of its own. The row takes back its
 * 16 px at the sides (`-mx-4`), so its label lines up with the labels of the fields.
 */
function DaylightSwitch({ control }: { control: Control<ZoneFields> }) {
  return (
    <FormField
      control={control}
      name="daylight"
      render={({ field }) => (
        <SwitchRow
          bare
          className="-mx-4"
          name={field.name}
          label={ui("zone.daylight")}
          help={ui("zone.daylightHelp")}
          checked={field.value}
          onCheckedChange={field.onChange}
        />
      )}
    />
  );
}

/** The name and the lux ceiling, side by side where the box is wide enough. */
function NameAndLux({ control }: { control: Control<ZoneFields> }) {
  return (
    <Columns kind="fields">
      <TextField
        control={control}
        name="name"
        label={ui("zone.name")}
        maxLength={NAME_MAX}
        autoComplete="off"
      />
      <TextField
        control={control}
        name="luxCeiling"
        label={ui("zone.lux")}
        suffix={ui("zone.luxUnit")}
        {...NUMERIC}
      />
    </Columns>
  );
}

/** Form for creating and changing a zone; fields stay in place on an error. */
export function ZoneForm(props: { start?: LightZone; onSave: Save; onCancel?: () => void }) {
  const z = props.start;
  const sent = useSaveForm<ZoneFields>({
    schema: zoneSchema,
    defaults: zoneDefaults(z),
    save: (f, clearNote) => props.onSave(toZoneInput(f), clearNote),
    refusable: ZONE_REFUSABLE,
    clear: !z,
  });
  const { control } = sent.form;
  const formId = useId();
  // Typed input that is not saved asks before the layer of the zone closes (US-QS-32).
  useUnsavedInput(sent.form.formState.isDirty);
  return (
    <Form {...sent.form}>
      <FormRoot
        id={formId}
        className="min-w-0"
        onSubmit={sent.send}
        aria-label={z ? ui("zone.editLabel", { name: z.name }) : ui("zone.createLabel")}
      >
        <Stack>
          <NameAndLux control={control} />
          <DaylightSwitch control={control} />
          {/* The PPFD is a second value of the same light: it waits behind "Mehr Angaben" and says what it is for (issue 1955). */}
          <FormMoreFields control={control} names={["ppfd"]}>
            <Field
              control={control}
              name="ppfd"
              label={ui("zone.ppfd")}
              optional
              suffix={ui("zone.ppfdUnit")}
              description={ui("zone.ppfdHelp")}
            >
              {(field) => <Input {...field} {...NUMERIC} />}
            </Field>
          </FormMoreFields>
          <FormNotices
            message={null}
            alertText={sent.alertText}
            alertRef={sent.alertRef}
            onDismiss={sent.dismiss}
          />
          <SaveBar
            formId={formId}
            label={z ? ui("zone.save") : ui("zone.create")}
            name={z ? undefined : ui("zone.createLabel")}
            running={sent.running}
            onCancel={props.onCancel}
          />
        </Stack>
      </FormRoot>
    </Form>
  );
}
