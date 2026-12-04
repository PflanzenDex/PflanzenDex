import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { FIRST_PLANT_STEPS, type Species } from "@pflanzendex/core";
import { ImportEntry } from "@/collection";
import { Button } from "@/shared/ui/button";
import { FormBar } from "@/shared/ui/form-bar";
import {
  LayerSheet,
  useLayer,
  useUnsavedInput,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useSay } from "@/shared/platform/announcer/use-say";
import {
  NEW_PLANT_LAYER,
  plantAddress,
} from "../../../shared/patterns/navigation/navigation/navigation";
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

type Token = () => Promise<string | undefined>;

interface Props {
  lookup: SpeciesLookup;
  api: string;
  token: Token;
  /** A species that is not found yet: leaves for the catalog. */
  onCatalog: () => void;
  /** "Mehr Angaben": the long form for the chosen species. */
  onMore: (species: Species) => void;
}

type Plant = ReturnType<typeof useFirstPlant>;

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

/** The content of the sheet: the step caption, the step, its links, and the bar (it draws into the top of the sheet). */
function Flow(props: Props & { onCreated: (plant: { id: string; name: string }) => void }) {
  const { api, token, onCreated } = props;
  const f = useFirstPlant(api, token);
  const places = usePlaces(api, token, f.setLocationId);
  // A chosen species or a typed search is input that a close asks about (SG-FORM-06).
  useUnsavedInput(f.species !== null || f.text.trim() !== "");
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
  const stepLabel = ui("stepOf", { n: f.index + 1, total: FIRST_PLANT_STEPS.length });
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
      {species ? (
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
          <PlaceField places={places} value={f.locationId} onChange={f.setLocationId} />
        </SaveStep>
      ) : (
        <SpeciesStep
          title={ui("chooseTitle")}
          lookup={props.lookup}
          api={api}
          token={token}
          text={f.text}
          onText={f.setText}
          species={f.species}
          onPick={f.pick}
          onCatalog={props.onCatalog}
          stepLabel={stepLabel}
        />
      )}
      <StepLinks f={f} species={species} onMore={props.onMore} />
      <StepBar f={f} species={species} />
      {species ? null : <ImportEntry />}
    </div>
  );
}

/**
 * A further plant (US-ONB-01, US-QS-32): a modal sheet at full height, not a page (SG-SHEET-02, SG-SHEET-09). The same two
 * steps as the first plant (species, then save with a changeable light need); "Abbrechen" at the leading edge of its bar,
 * "Weiter" and then "Anlegen" at the trailing edge. The place of the last plant is suggested with its light, never stored
 * unseen (P-10); "Mehr Angaben" opens the long form "Pflanze anlegen" for the chosen species. After the save the sheet closes
 * with no question, the live region says what was saved, and the page of the new plant opens.
 */
export function AddPlant(props: Props) {
  const { open, closeLayer } = useLayer(NEW_PLANT_LAYER);
  const navigate = useNavigate();
  const say = useSay();
  const [landOn, setLandOn] = useState<string | null>(null);
  // The sheet is gone when its address is: only then the page of the new plant is pushed, so Back lands on the list.
  useEffect(() => {
    if (landOn === null || open) return;
    setLandOn(null);
    void navigate(plantAddress(landOn));
  }, [landOn, open, navigate]);
  const created = (plant: { id: string; name: string }) => {
    say(ui("created", { name: plant.name }));
    setLandOn(plant.id);
    closeLayer();
  };
  return (
    <LayerSheet id={NEW_PLANT_LAYER} title={ui("title")} fullHeight>
      <Flow {...props} onCreated={created} />
    </LayerSheet>
  );
}
