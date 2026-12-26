import { useCallback, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useWatch } from "react-hook-form";
import { specimenName } from "@pflanzendex/core";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import type { ApiError } from "../../../../shared/data";
import { MarkerInput } from "../marker-fields/marker-fields";
import { PlantTask, ErrorNotice, Quiet } from "../../../specimens/cards/parts/parts";
import { FormBar } from "@/shared/ui/form-bar";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { refusalText } from "@/shared/lib/error-text";
import { useEdited } from "../../../specimens/model/refusal";
import { markerSchema, type MarkerFields } from "../../../specimens/model/schemas";
import { namedSpecies, nameInText } from "@/shared/species-name/species-name";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./marker-form.de.json";
const tx = texts(table);

/** The id of the marker form; the bar of its sheet submits it through the `form` attribute (SG-SHEET-04). */
const FORM_ID = "marker-form";

type Send = (marker: string) => Promise<ApiError | null>;

/**
 * The marker field and its save (US-BES-03). An emptied field saves "no marker"; it is refused at the field, before the save
 * where the clash is known (`speciesTaken`) and after it where the server finds it (`specimen.name_taken`).
 */
function useMarkerFields(props: {
  speciesName: string | null;
  marker: string | null;
  speciesTaken: boolean;
  onSend: Send;
}) {
  const taken = tx("speciesTaken", { species: props.speciesName ?? "" });
  const form = useFieldForm<MarkerFields>({
    resolver: zodResolver(markerSchema(props.speciesTaken ? taken : null)),
    defaultValues: { marker: props.marker ?? "" },
  });
  // The form tells its address whether it differs from its start value: that arms the guard against Back (SG-FORM-06).
  useUnsavedInput(form.formState.isDirty);
  const [error, setError] = useState<ApiError | null>(null);
  const typed = useWatch({ control: form.control, name: "marker" }).trim();
  useEdited(
    form,
    useCallback(() => setError(null), []),
  );
  const submit = form.handleSubmit(async ({ marker }) => {
    const refused = await props.onSend(marker);
    if (refused?.code !== "specimen.name_taken" || marker) return setError(refused);
    form.setError("marker", { message: taken }, { shouldFocus: true });
  });
  return { form, error, typed, submit };
}

/**
 * Give a specimen a marker, change it or empty it (US-BES-03). The new name is shown before saving (DM-BES-03); the form
 * says that only the name changes, not the history (renaming changes no references).
 */
export function MarkerForm(props: {
  name: string;
  speciesName: string | null;
  /** The scientific name of the species: italic wherever the species name shows it (SG-TYPE-06). */
  scientific?: string | null | undefined;
  marker: string | null;
  /** Emptying the marker would title two plants with the species name. */
  speciesTaken: boolean;
  onSend: Send;
  /** The close the person asks for: the owner of the form's address leaves, or asks "Eingabe verwerfen?" first. */
  onCancel: () => void;
  /** The question "Eingabe verwerfen?" is up (SG-FORM-06). */
  asking?: boolean;
}) {
  const { form, error, typed, submit } = useMarkerFields(props);
  return (
    <PlantTask
      title={tx("title")}
      name={props.name}
      scientific={props.scientific}
      onClose={props.onCancel}
      asking={props.asking}
      editsStored
    >
      <Form {...form}>
        <FormRoot id={FORM_ID} onSubmit={submit} aria-label={tx("form")}>
          <Stack>
            {props.speciesName && (
              // One line that says what the plant will be called: secondary text, no frame, no lead above it (#1978, SG-LIST-04).
              <Quiet live className="m-0 break-words">
                {nameInText(
                  tx("preview", { name: specimenName(props.speciesName, typed || null) }),
                  namedSpecies(props.scientific, props.speciesName),
                )}
              </Quiet>
            )}
            <MarkerInput
              control={form.control}
              name="marker"
              label={tx("label")}
              description={tx("hint")}
              placeholder={tx("placeholder")}
            />
            {error && (
              <ErrorNotice>
                <p>{refusalText(error)}</p>
              </ErrorNotice>
            )}
            <FormBar
              formId={FORM_ID}
              confirmName={tx("submitName")}
              pending={form.formState.isSubmitting}
              needsNetwork
            >
              {tx("submit")}
            </FormBar>
          </Stack>
        </FormRoot>
      </Form>
    </PlantTask>
  );
}
