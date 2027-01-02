import { useId, useState, type MutableRefObject } from "react";
import type { ControllerRenderProps, Control } from "react-hook-form";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { FormField, FormItem, FormMessage } from "@/shared/ui/form";
import { SearchInput } from "@/shared/ui/search-input";
import { Select } from "@/shared/ui/select";
import { Label } from "@/shared/ui/label";
import { plantLines, speciesAndPlace } from "@/collection";
import { CheckRow } from "@/shared/lists/check-row/check-row";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { texts } from "@/shared/lib/text-rules/texts";
import type { TreatableSpecimen } from "../../../../shared/api/treatments-api";
import type { TreatmentFields } from "../../../../shared/schemas";
import { ChosenPlants } from "../chosen-plants/chosen-plants";
import table from "../plan-layer.de.json";

const ui = texts(table);

/** The value of the location filter for plants without a location (P-08); no real location has this name. */
const UNKNOWN_PLACE = "__unknown__";
/** Search and location filter show only above this many plants (F-0101, starting value, assumption): a short list needs neither. */
const FILTER_ABOVE = 8;

type Field = ControllerRenderProps<TreatmentFields, "specimenIds">;

const normal = (text: string) => text.trim().toLocaleLowerCase("de-DE");

/** Every name a plant is found by: a row shows the own name and the species apart (SG-TYPE-08). */
const namesOf = (s: TreatableSpecimen) =>
  [s.name, s.speciesName, s.speciesLatinName, s.speciesGermanName].filter((n) => n != null);

/** Plants with a name that holds the search text and that stand at the chosen location (US-BEH-01). */
function shownPlants(
  specimens: readonly TreatableSpecimen[],
  query: string,
  place: string,
): TreatableSpecimen[] {
  const q = normal(query);
  return specimens.filter(
    (s) =>
      namesOf(s).some((n) => normal(n).includes(q)) &&
      (place === "" || (place === UNKNOWN_PLACE ? !s.location : s.location === place)),
  );
}

/**
 * The search field on its own full-width line at the top, the location filter below it as a labelled field (US-QS-32,
 * issue 1960). "Standort unbekannt" appears only when some plant has none. In a narrow box both stack at full width, so
 * "Alle Standorte" is never cut; from the width of two form fields they share one row (`Columns`).
 */
function PickFilters(props: {
  specimens: readonly TreatableSpecimen[];
  query: string;
  onQuery: (query: string) => void;
  place: string;
  onPlace: (place: string) => void;
}) {
  const { specimens, place } = props;
  const placeId = useId();
  const searchId = useId();
  const places = [...new Set(specimens.flatMap((s) => (s.location ? [s.location] : [])))].sort(
    (a, b) => a.localeCompare(b, "de"),
  );
  return (
    <Columns kind="fields">
      <Stack dense>
        <Label htmlFor={searchId}>{ui("pick.search")}</Label>
        <SearchInput
          id={searchId}
          placeholder={ui("pick.searchPlaceholder")}
          autoComplete="off"
          value={props.query}
          onChange={(e) => props.onQuery(e.target.value)}
          onClear={() => props.onQuery("")}
          className="w-full"
        />
      </Stack>
      <Stack dense>
        <Label htmlFor={placeId}>{ui("pick.place")}</Label>
        <Select id={placeId} value={place} onChange={(e) => props.onPlace(e.target.value)}>
          <option value="">{ui("pick.allPlaces")}</option>
          {places.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          {specimens.some((s) => !s.location) && (
            <option value={UNKNOWN_PLACE}>{ui("pick.unknownPlace")}</option>
          )}
        </Select>
      </Stack>
    </Columns>
  );
}

/** The rows of the shown plants as one scrolling list (SG-LIST-01); the choice lives in the form field. */
function PickList(props: {
  field: Field;
  invalid: boolean;
  shown: readonly TreatableSpecimen[];
  resetKey: string;
  focusRef?: MutableRefObject<HTMLInputElement | null>;
}) {
  const { field } = props;
  const toggle = (id: string) =>
    field.onChange(
      field.value.includes(id) ? field.value.filter((x) => x !== id) : [...field.value, id],
    );
  if (props.shown.length === 0)
    return <p className="text-sm text-muted-foreground">{ui("pick.none")}</p>;
  return (
    <ScrollEntries
      items={props.shown}
      // Nothing is asked for past the plants at hand: the whole list scrolls with the sheet.
      pageSize={props.shown.length}
      label={ui("pick.label")}
      resetKey={props.resetKey}
      getKey={(s) => s.id}
      listClassName={OBJECT_GROUP}
      renderItem={(s, index) => {
        const { title, species } = plantLines(s);
        return (
          <CheckRow
            bare
            name={field.name}
            ref={(el) => {
              if (index === 0 && props.focusRef) props.focusRef.current = el;
            }}
            title={title}
            meta={speciesAndPlace(species, s.location ?? ui("pick.unknownPlace"))}
            invalid={props.invalid}
            checked={field.value.includes(s.id)}
            onChange={() => toggle(s.id)}
            onBlur={field.onBlur}
          />
        );
      }}
    />
  );
}

/**
 * The plants to plan for (F-0109; US-BEH-01): a search and a location filter (both only above 8 plants, F-0101), the
 * chosen plants by name (Q-62) and one scrolling list of rows with a check mark. The choice is kept across searches; a
 * search or location that matches nothing says so (P-09). It writes the form field `specimenIds`, the same field as the
 * plant layer's form.
 */
export function SpecimenPicker(props: {
  control: Control<TreatmentFields>;
  specimens: readonly TreatableSpecimen[];
  /** Receives the first checkbox of the list, so a refused choice can move the focus there. */
  focusRef?: MutableRefObject<HTMLInputElement | null>;
}) {
  const { control, specimens } = props;
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState("");
  const shown = shownPlants(specimens, query, place);
  return (
    <FormField
      control={control}
      name="specimenIds"
      render={({ field, fieldState }) => (
        <FormItem>
          {specimens.length > FILTER_ABOVE && (
            <PickFilters
              specimens={specimens}
              query={query}
              onQuery={setQuery}
              place={place}
              onPlace={setPlace}
            />
          )}
          {fieldState.error ? (
            <FormMessage />
          ) : (
            <ChosenPlants
              names={specimens.filter((s) => field.value.includes(s.id)).map((s) => s.name)}
            />
          )}
          <PickList
            field={field}
            invalid={Boolean(fieldState.error)}
            shown={shown}
            resetKey={`${query}|${place}`}
            {...(props.focusRef ? { focusRef: props.focusRef } : {})}
          />
        </FormItem>
      )}
    />
  );
}
