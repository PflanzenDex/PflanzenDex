import { useCallback, useEffect, useRef } from "react";
import { FIRST_PLANT_STEPS, type Species } from "@pflanzendex/core";
import { ImportEntry, type CreateFields } from "@/collection";
import { Button } from "@/shared/ui/button";
import { FormBar } from "@/shared/ui/form-bar";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  SpeciesStep,
  type SpeciesLookup,
} from "../onboarding/onboarding-wizard/species-step/species-step";
import { SaveStep } from "../onboarding/onboarding-wizard/save-step/save-step";
import { useFirstPlant } from "../onboarding/onboarding-wizard/use-first-plant";
import { PlaceField, usePlaces } from "./place-field/place-field";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./add-plant.de.json";

const ui = texts(table);

/** What the quick flow needs from the app. */
export type FlowProps = {
  lookup: SpeciesLookup;
  api: string;
  token: () => Promise<string | undefined>;
  /** A species that is not found yet: leaves for the catalog. */
  onCatalog: () => void;
  /** "Mehr Angaben": the long form for the chosen species, in this sheet (the app hands the species back as `species`). */
  onMore: (species: Species) => void;
};

type Plant = ReturnType<typeof useFirstPlant>;
type PlaceChoices = ReturnType<typeof usePlaces>;

/**
 * The actions of the two steps in the top bar of the sheet (US-QS-32, SG-SHEET-04, SG-SHEET-09): "Weiter" while a species is
 * chosen, then "Anlegen". The confirming action is inactive, not disabled, while it waits for the species, the zones or the
 * marker rule: it keeps the keyboard focus (PF-045) and shows the wait (P-10). "Abbrechen" is the sheet's close, which asks
 * "Eingabe verwerfen?" while input is unsaved (SG-FORM-06).
 */
function StepBar(props: { f: Plant; species: Species | null }) {
  const { f } = props;
  if (f.index === 0 || !props.species)
    return (
      <FormBar
        onConfirm={() => (f.species ? f.setIndex(1) : undefined)}
        inactive={f.species === null}
      >
        {FIRST_PLANT_STEPS[0]?.actionLabel}
      </FormBar>
    );
  const blocked = f.saving || f.zones === null || f.marker.rule === null;
  return (
    <FormBar
      onConfirm={() => (blocked ? undefined : void f.save())}
      inactive={blocked}
      busy={blocked && !f.zonesError}
    >
      {ui("create")}
    </FormBar>
  );
}

/** What the second step offers besides the bar: back to the species, and the long form for it (plain and ghost, SG-BTN-01). */
function StepLinks(props: { f: Plant; species: Species | null; onMore: (s: Species) => void }) {
  const { f, species } = props;
  if (f.index === 0 || !species) return null;
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Button type="button" variant="plain" onClick={() => f.setIndex(0)}>
        {ui("back")}
      </Button>
      <Button type="button" variant="ghost" onClick={() => props.onMore(species)}>
        {ui("more")}
      </Button>
    </div>
  );
}

/** The step that shows: the species search, or the save step with the place, the light need and the marker. */
function StepBody(props: FlowProps & { f: Plant; species: Species | null; places: PlaceChoices }) {
  const { f, species } = props;
  const stepLabel = ui("stepOf", { n: f.index + 1, total: FIRST_PLANT_STEPS.length });
  if (!species)
    return (
      <SpeciesStep
        title={ui("chooseTitle")}
        lookup={props.lookup}
        api={props.api}
        token={props.token}
        text={f.text}
        onText={f.setText}
        species={f.species}
        onPick={f.pick}
        onCatalog={props.onCatalog}
        stepLabel={stepLabel}
      />
    );
  return (
    <SaveStep
      species={species}
      zones={f.zones}
      zonesError={f.zonesError}
      onRetryZones={f.retryZones}
      zoneId={f.zoneId}
      onZone={f.setZoneId}
      error={f.error}
      dismiss={f.dismissError}
      marker={f.marker}
      stepLabel={stepLabel}
    >
      <PlaceField places={props.places} value={f.locationId} onChange={f.setLocationId} />
    </SaveStep>
  );
}

/** The content of the sheet: the step caption, the step, its links, and the bar (it draws into the top of the sheet). */
export function Flow(
  props: FlowProps & {
    onCreated: (plant: { id: string; name: string }) => void;
    /** "Mehr Angaben": what step 2 holds goes to the long form with the species. */
    onCarry: (speciesId: string, start: CreateFields) => void;
  },
) {
  const { api, token, onCreated } = props;
  const f = useFirstPlant(api, token);
  const places = usePlaces(api, token, f.setLocationId);
  // A chosen species or a typed search is input that a close asks about (SG-FORM-06). The system Back from step 2 returns to
  // step 1 with the pick kept and asks nothing; the Back from step 1 asks (SG-NAV-05, F-0179).
  const { index, setIndex } = f;
  const toFirstStep = useCallback(() => setIndex(0), [setIndex]);
  useUnsavedInput(f.species !== null || f.text.trim() !== "", index === 1 ? toFirstStep : null);
  // The sheet is told once when the plant is saved, with the latest handler.
  const told = useRef(onCreated);
  useEffect(() => {
    told.current = onCreated;
  });
  const created = f.created;
  useEffect(() => {
    if (created) told.current(created);
  }, [created]);
  const species = f.index === 1 ? f.species : null;
  return (
    <div className="flex flex-col gap-3" ref={f.box}>
      {/* Not a live region: the focused heading of the step says "Schritt n von m" once (US-ACC-03, issue 1612). */}
      <p className="m-0 text-sm font-semibold">
        {ui("step", {
          n: f.index + 1,
          total: FIRST_PLANT_STEPS.length,
          title: FIRST_PLANT_STEPS[f.index]?.title ?? "",
        })}
      </p>
      <StepBody {...props} f={f} species={species} places={places} />
      <StepLinks
        f={f}
        species={species}
        onMore={(chosen) => {
          props.onCarry(chosen.id, {
            ...f.marker.form.getValues(),
            locationId: f.locationId,
            lightZoneId: f.zoneId,
          });
          props.onMore(chosen);
        }}
      />
      <StepBar f={f} species={species} />
      {species ? null : <ImportEntry />}
    </div>
  );
}
