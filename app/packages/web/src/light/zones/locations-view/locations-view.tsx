import { useId } from "react";
import { useWatch, type Control } from "react-hook-form";
import { Form, FormField, FormItem, FormMessage, FormRoot } from "@/shared/ui/form";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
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

/**
 * The line under the zone field: what "Keine Lichtzone" costs, said only while it is chosen (issue 1953), and the sentence of
 * what a change of the zone reaches when there is one (Q-139).
 */
const zoneDescription = (none: boolean, note?: string) =>
  [none ? ui("location.zoneHint") : "", note].filter(Boolean).join(" ") || undefined;

/** The choices of the zone field: every zone of the account, then the short "Keine Lichtzone" (issue 1953). */
const ZoneOptions = ({ zones }: { zones: readonly LightZone[] }) => (
  <>
    {zones.map((z) => (
      <option key={z.id} value={z.id}>
        {zoneLabel(z.name)}
      </option>
    ))}
    <option value="">{ui("location.zoneNone")}</option>
  </>
);

/**
 * The zone a new location starts in (issue 1953): the first zone for adult plants. The first zone of the account is the
 * cutting light, which no adult plant stands in (US-LIC-01), so the choice starts at the second; an account with fewer
 * zones starts with none, which says what it costs.
 */
const startZone = (zones: readonly LightZone[]): string =>
  [...zones].sort((a, b) => a.sortOrder - b.sortOrder)[1]?.id ?? "";

/** Two choices are a segmented control (SG-CTRL-04), "Innen" first: the kind of the location, bound to the form. */
function KindField({ control }: { control: Control<LocationFields> }) {
  return (
    <FormField
      control={control}
      name="kind"
      render={({ field }) => (
        <FormItem>
          <span className="text-sm font-semibold leading-none">{ui("location.kind")}</span>
          <SegmentedControl
            label={ui("location.kind")}
            options={[
              { value: "indoor", label: ui("location.indoor") },
              { value: "outdoor", label: ui("location.outdoor") },
            ]}
            value={field.value}
            onChange={field.onChange}
          />
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** The hint of the zone field follows the choice, so the form reads the zone it holds right now. */
function ZoneField(props: {
  control: Control<LocationFields>;
  zones: readonly LightZone[];
  note: string | undefined;
}) {
  const none = useWatch({ control: props.control, name: "lightZoneId" }) === "";
  return (
    <SelectField
      control={props.control}
      name="lightZoneId"
      label={ui("location.zone")}
      description={zoneDescription(none, props.note)}
    >
      <ZoneOptions zones={props.zones} />
    </SelectField>
  );
}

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
    defaults: {
      name: s?.name ?? "",
      lightZoneId: s ? (s.lightZoneId ?? "") : startZone(props.zones),
      kind: s?.kind ?? "indoor",
    },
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
        <ZoneField control={control} zones={props.zones} note={props.zoneNote} />
        <KindField control={control} />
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
