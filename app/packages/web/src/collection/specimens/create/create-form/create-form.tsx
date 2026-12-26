import { useEffect } from "react";
import type { Species, LightLocation, LightZone, Specimen } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { FormBar } from "@/shared/ui/form-bar";
import { Form, FormRoot } from "@/shared/ui/form";
import { isKeyConflict, useKeepChange, type ApiError } from "../../../../shared/data";
import { NamePreview, OtherFields, SpeciesLine } from "../create-fields/create-fields";
import type { CreateInput } from "../create-input";
import type { KeepOffer } from "../create-keep/plan-keep";
import { MarkerFields } from "../../../markers/marker/marker-fields/marker-fields";
import type { Sibling } from "../../../markers/marker/marker-rule";
import { ErrorNotice } from "../../cards/parts/parts";
import { texts } from "@/shared/lib/text-rules/texts";
import { namedSpecies, nameInText, type NamedSpecies } from "@/shared/species-name/species-name";
import table from "./create-form.de.json";
import { nameConflict } from "../../model/text";
import { useCreateFormState } from "./create-form.state";

const ui = texts(table);

/** The id of the create form; the bar of its sheet submits it through the `form` attribute (US-BES-02, SG-SHEET-04). */
const FORM_ID = "create-form";

/**
 * A key conflict keeps "Hinweis schließen", which closes it and frees the key (US-QS-03), and, where the saved plant can take
 * the keeper's change through its setters, "Änderung sichern" (US-QS-03). When a changed field has no setter after the create, the
 * banner says which and stays dismiss-only. Other refusals stay until acted on.
 */
function ErrorBox({
  text,
  error,
  offer,
  onKeep,
  onDismiss,
  species,
}: {
  species: NamedSpecies | undefined;
  text: string;
  error: ApiError;
  offer: KeepOffer | null;
  onKeep: () => Promise<string | null>;
  onDismiss: () => void;
}) {
  const conflict = nameConflict(error);
  const { action, problem } = useKeepChange(error, offer?.kind === "keep" ? onKeep : undefined);
  const note = problem ?? (offer?.kind === "fixed" ? offer.text : null);
  return (
    <ErrorNotice {...(action ? { action } : {})} {...(isKeyConflict(error) ? { onDismiss } : {})}>
      <p>{text}</p>
      {conflict && (
        <>
          {conflict.existing.map((v) => (
            <p key={v.id}>{nameInText(ui("alreadyThere", { name: v.name }), species)}</p>
          ))}
          <p>{nameInText(ui("withMarker", { name: conflict.name }), species)}</p>
        </>
      )}
      {note && <p>{note}</p>}
    </ErrorNotice>
  );
}

const FIELD =
  "input:not([type='hidden']):not([disabled]), select:not([disabled]), textarea:not([disabled])";
/** The focus rests on the layer itself or its title: nothing the keeper chose. */
const AT_REST = "[role='dialog'], h1, h2";

/**
 * The form is for new input, so its first field takes the focus when it comes in (SG-SHEET-07). It comes in after its data (the
 * other plants of the species): the sheet opened on its title before that, and the focus would stay there. A focus that the
 * keeper put on a control of the form stays.
 */
function useFocusFirstField(id: string) {
  useEffect(() => {
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && !active.matches(AT_REST)) return;
    document.getElementById(id)?.querySelector<HTMLElement>(FIELD)?.focus({ preventScroll: true });
  }, [id]);
}

/**
 * Create specimen (US-BES-02, US-BES-03): only the species is required for the first specimen. The name is fixed
 * before saving and is already shown here (DM-BES-03). From the second specimen on the marker is required (it starts
 * empty, with an example, Q-120); from the third on the form asks for the markers that existing specimens still miss, before it saves.
 * The location is unknown until the keeper chooses one, since a target location is supplied only by the care phase
 * (PHA); none of it is invented (P-08). It is the content of the sheet "Pflanze anlegen" (US-QS-32, SG-SHEET-09): the species
 * is its first line, "Abbrechen" and "Anlegen" are in the top bar, and typed input is asked about before a close.
 */
export function CreateForm(props: {
  species: Species;
  /** The active specimens of this species (from the cards). */
  siblings: readonly Sibling[];
  locations: readonly LightLocation[];
  /** The own light zones for the zone field; `failed` says they could not be loaded (US-LIC-02). */
  zones: { items: readonly LightZone[]; failed: boolean };
  onSend: (input: CreateInput) => Promise<ApiError | null>;
  errorStart?: ApiError;
  /** Frees the key of the create when the keeper dismisses a key conflict (US-QS-03). */
  onDismissRefusal?: () => void;
  /** "Änderung sichern" of a key conflict (US-QS-03). */
  onKeep?: (saved: Specimen, input: CreateInput) => Promise<string | null>;
}) {
  const { form, rule, error, alertText, dismiss, offer, keep, speciesName, submit, today } =
    useCreateFormState(props);
  useFocusFirstField(FORM_ID);
  const named = namedSpecies(props.species.latinName, props.species.germanName);
  return (
    <Stack>
      <p className="m-0 break-words font-semibold">
        <SpeciesLine species={props.species} />
      </p>
      <Form {...form}>
        <FormRoot id={FORM_ID} onSubmit={submit} aria-label={ui("formLabel")}>
          <Stack>
            <NamePreview control={form.control} speciesName={speciesName} species={named} />
            <MarkerFields
              control={form.control}
              speciesName={speciesName}
              scientific={props.species.latinName}
              required={rule.required}
              missing={rule.missing}
            />
            <OtherFields
              control={form.control}
              locations={props.locations}
              zones={props.zones}
              today={today}
            />
            {error && alertText !== null && (
              <ErrorBox
                text={alertText}
                species={named}
                error={error}
                offer={offer}
                onKeep={keep}
                onDismiss={dismiss}
              />
            )}
            <FormBar formId={FORM_ID} pending={form.formState.isSubmitting} needsNetwork>
              {ui("submit")}
            </FormBar>
          </Stack>
        </FormRoot>
      </Form>
    </Stack>
  );
}
