import { useWatch, type Control } from "react-hook-form";
import {
  specimenName,
  type Species,
  type LightLocation,
  type LightZone,
  zoneLabel,
} from "@pflanzendex/core";
import { Checkbox } from "@/shared/ui/checkbox";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/ui/form";
import { Select } from "@/shared/ui/select";
import { CatchDateField } from "../../../markers/catch-date/catch-date-field/catch-date-field";
import type { CreateFields } from "../../model/schemas";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./create-fields.de.json";
import {
  nameInText,
  SpeciesNameInline,
  type NamedSpecies,
} from "@/shared/species-name/species-name";

const ui = texts(table);

/**
 * The own light zone of the specimen, chosen from the own zones (US-LIC-02); empty = derived (P-08). It is "Lichtzone", not
 * "Lichtbedarf": the need is the species' value that step 2 shows (Q-119), the zone is the place's light (owner decision 2026-12-14).
 */
function ZoneField(props: {
  control: Control<CreateFields>;
  zones: { items: readonly LightZone[]; failed: boolean };
}) {
  return (
    <FormField
      control={props.control}
      name="lightZoneId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{ui("zoneLabel")}</FormLabel>
          <FormControl>
            <Select {...field}>
              <option value="">{ui("zoneDerived")}</option>
              {props.zones.items.map((z) => (
                <option key={z.id} value={z.id}>
                  {zoneLabel(z.name)}
                </option>
              ))}
            </Select>
          </FormControl>
          <FormDescription>
            {props.zones.failed ? ui("zoneFailed") : ui("zoneHint")}
          </FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** "Das ist ein Steckling" with its hint: the long form and the group "Mehr Angaben" of step 2 use the same words (F-0194). */
export function CuttingField(props: { control: Control<CreateFields> }) {
  return (
    <FormField
      control={props.control}
      name="cutting"
      render={({ field }) => (
        <FormItem>
          <FormControl>
            <Checkbox
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              checked={field.value}
              onChange={(e) => field.onChange(e.target.checked)}
            >
              {ui("cutting")}
            </Checkbox>
          </FormControl>
          <FormDescription>{ui("cuttingHint")}</FormDescription>
        </FormItem>
      )}
    />
  );
}

export function OtherFields(props: {
  control: Control<CreateFields>;
  locations: readonly LightLocation[];
  zones: { items: readonly LightZone[]; failed: boolean };
  today: string;
}) {
  return (
    <>
      <CuttingField control={props.control} />
      <FormField
        control={props.control}
        name="locationId"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{ui("placeLabel")}</FormLabel>
            <FormControl>
              <Select {...field}>
                <option value="">{ui("placeUnknown")}</option>
                {props.locations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <ZoneField control={props.control} zones={props.zones} />
      <CatchDateField control={props.control} today={props.today} />
    </>
  );
}

/**
 * The species of the new plant, the subject line under the title (SG-HEAD-01, US-QS-32): the title "Pflanze anlegen" is the
 * bar's, and this line says which species the form is for.
 */
export function SpeciesLine({ species }: { species: Species }) {
  return (
    <>
      {ui("species")}{" "}
      <SpeciesNameInline scientific={species.latinName} german={species.germanName} />
    </>
  );
}

/**
 * The name as it will be saved, updated while the keeper types the marker (DM-BES-03): a plain line, not a framed pseudo-field
 * (F-0194, SG-SHAPE-06).
 */
export function NamePreview(props: {
  control: Control<CreateFields>;
  speciesName: string;
  species: NamedSpecies | undefined;
}) {
  const marker = useWatch({ control: props.control, name: "marker" });
  return (
    <p className="m-0 break-words font-semibold" aria-live="polite">
      {nameInText(
        ui("name", { name: specimenName(props.speciesName, marker.trim() || null) }),
        props.species,
      )}
    </p>
  );
}
