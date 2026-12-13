import { useId } from "react";
import { Form, FormRoot } from "@/shared/ui/form";
import type { ApiError, LightLocation, LightZone } from "../../shared/light-api/light-api";
import {
  FORM_GRID,
  RefusalAlert,
  SaveBar,
  SelectField,
  useSaveForm,
} from "../../shared/ui/form/form";
import { TextField } from "@/shared/ui/input";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  LOCATION_REFUSABLE,
  NAME_MAX,
  locationSchema,
  toLocationInput,
  type LocationFields,
} from "../../shared/schemas";
import { zoneLabel } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../light.de.json";

const ui = texts(table);

export interface LocationInput {
  name: string;
  lightZoneId: string | null;
  kind: "indoor" | "outdoor";
}

/** The hint under the zone field, and the sentence of what a change of the zone reaches when there is one (Q-139). */
const zoneDescription = (note?: string) =>
  [ui("location.zoneHint"), note].filter(Boolean).join(" ");

/** The choices of the zone field: no zone, then every zone of the account. */
const ZoneOptions = ({ zones }: { zones: readonly LightZone[] }) => (
  <>
    <option value="">{ui("location.zoneNone")}</option>
    {zones.map((z) => (
      <option key={z.id} value={z.id}>
        {zoneLabel(z.name)}
      </option>
    ))}
  </>
);

/** `clearNote` removes the form's refusal: a key conflict of a new location carries a dismiss that calls it (US-QS-03). */
type Save = (e: LocationInput, clearNote: () => void) => Promise<ApiError | null>;

export function LocationForm(props: {
  zones: readonly LightZone[];
  start?: LightLocation;
  onSave: Save;
  onCancel?: () => void;
  /** A sentence under the zone field that says what a change of the zone reaches (Q-139): "Gilt für 6 Pflanzen in „Bad“." */
  zoneNote?: string | undefined;
}) {
  const s = props.start;
  const sent = useSaveForm<LocationFields>({
    schema: locationSchema,
    defaults: { name: s?.name ?? "", lightZoneId: s?.lightZoneId ?? "", kind: s?.kind ?? "indoor" },
    save: (f, clearNote) => props.onSave(toLocationInput(f), clearNote),
    refusable: LOCATION_REFUSABLE,
    clear: !s,
  });
  const { control } = sent.form;
  const formId = useId();
  // Typed input that is not saved asks before the layer of the location closes (US-QS-32).
  useUnsavedInput(sent.form.formState.isDirty);
  return (
    <Form {...sent.form}>
      <FormRoot
        id={formId}
        className={FORM_GRID}
        onSubmit={sent.send}
        aria-label={s ? ui("location.editLabel", { name: s.name }) : ui("location.createLabel")}
      >
        <TextField
          control={control}
          name="name"
          label={ui("location.name")}
          maxLength={NAME_MAX}
          autoComplete="off"
        />
        <SelectField
          control={control}
          name="lightZoneId"
          label={ui("location.zone")}
          description={zoneDescription(props.zoneNote)}
        >
          <ZoneOptions zones={props.zones} />
        </SelectField>
        <SelectField control={control} name="kind" label={ui("location.kind")}>
          <option value="indoor">{ui("location.indoor")}</option>
          <option value="outdoor">{ui("location.outdoor")}</option>
        </SelectField>
        <RefusalAlert sent={sent} />
        <SaveBar
          formId={formId}
          label={s ? ui("location.save") : ui("location.createLabel")}
          running={sent.running}
          onCancel={props.onCancel}
        />
      </FormRoot>
    </Form>
  );
}
