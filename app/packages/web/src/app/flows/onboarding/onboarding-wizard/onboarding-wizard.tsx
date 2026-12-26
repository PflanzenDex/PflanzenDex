import { useRef, type ReactNode, type RefObject } from "react";
import { FIRST_PLANT_STEPS } from "@pflanzendex/core";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { Button } from "@/shared/ui/button";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { useReturnFocus } from "@/shared/feedback/undo-row/use-undo";
import { CreatedStep } from "./created-step/created-step";
import { SaveButton } from "./save-step/save-button/save-button";
import { SaveStep } from "./save-step/save-step";
import { SkippedLine } from "./skip-window/skipped-line/skipped-line";
import { useSkipWindow } from "./skip-window/use-skip-window";
import { SpeciesStep, type SpeciesLookup } from "./species-step/species-step";
import { useFirstPlant } from "./use-first-plant";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./onboarding-wizard.de.json";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
type Flow = ReturnType<typeof useFirstPlant>;

function Buttons(props: {
  f: Flow;
  onSkip: () => void;
  skipRef: RefObject<HTMLButtonElement | null>;
}) {
  const { f } = props;
  // The save and the skip both write (the skip stores the end of the guide after its undo window): one reason below (US-QS-30).
  return (
    <NetworkSlot>
      <ControlRow stack>
        {f.index === 1 && (
          <>
            <SaveButton f={f}>{FIRST_PLANT_STEPS[1]?.actionLabel}</SaveButton>
            <Button type="button" variant="plain" onClick={() => f.setIndex(0)}>
              {ui("back")}
            </Button>
          </>
        )}
        <Button
          ref={props.skipRef}
          type="button"
          variant="ghost"
          needsNetwork
          onClick={props.onSkip}
        >
          {ui("skip")}
        </Button>
      </ControlRow>
    </NetworkSlot>
  );
}

function Step(props: {
  f: Flow;
  lookup: SpeciesLookup;
  api: string;
  token: Token;
  onCatalog: () => void;
  /** "Schritt n von m", read once by the focused heading of the step (US-ACC-03). */
  stepLabel: string;
}) {
  const { f } = props;
  if (f.index === 1 && f.species)
    return (
      <SaveStep
        species={f.species}
        zones={f.zones}
        zonesError={f.zonesError}
        onRetryZones={f.retryZones}
        zoneId={f.zoneId}
        onZone={f.setZoneId}
        error={f.error}
        dismiss={f.dismissError}
        marker={f.marker}
        stepLabel={props.stepLabel}
      />
    );
  return (
    <SpeciesStep
      lookup={props.lookup}
      api={props.api}
      token={props.token}
      text={f.text}
      onText={f.setText}
      onPick={f.pick}
      onCatalog={props.onCatalog}
      stepLabel={props.stepLabel}
    />
  );
}

/** The step of the guide: its caption, the step, the actions and the other way to the first plant (on step 1). */
function Steps(props: {
  f: Flow;
  lookup: SpeciesLookup;
  api: string;
  token: Token;
  onChoosePlant: () => void;
  onSkip: () => void;
  skipRef: RefObject<HTMLButtonElement | null>;
  entry: ReactNode;
}) {
  const { f } = props;
  return (
    <>
      {/* Not a live region: the focused heading of the step says "Schritt n von m" once (US-ACC-03, issue 1612). */}
      <p className="m-0 self-start rounded-full border border-current px-2.5 py-0.5 text-sm font-semibold">
        {ui("step", {
          n: f.index + 1,
          total: FIRST_PLANT_STEPS.length,
          title: FIRST_PLANT_STEPS[f.index]?.title ?? "",
        })}
      </p>
      <Step
        f={f}
        lookup={props.lookup}
        api={props.api}
        token={props.token}
        onCatalog={props.onChoosePlant}
        stepLabel={ui("stepOf", { n: f.index + 1, total: FIRST_PLANT_STEPS.length })}
      />
      <Buttons f={f} onSkip={props.onSkip} skipRef={props.skipRef} />
      {f.index === 0 ? props.entry : null}
    </>
  );
}

/**
 * The start of a new account (US-ONB-01): the first plant first, in two steps (species, save). No location and no light
 * zone is asked; the light need comes from the species and can be changed. Going back keeps what was entered. The
 * guide can be skipped at any time, with one tap: for 8 s a line "Einführung übersprungen" with "Rückgängig" takes the place
 * of the guide, which stays mounted and hidden so the undo gives back the very step it left (SG-FEED-03, F-0333).
 */
export function OnboardingWizard(props: {
  lookup: SpeciesLookup;
  api: string;
  token: Token;
  /** Leaves for the species catalog (a species that is not found yet). */
  onChoosePlant: () => void;
  /** Skipped, and the undo window has run out or the keeper left: Heute shows the normal first-plant action (US-ACC-03). */
  onSkip: () => void;
  /** The first plant is saved and the keeper goes on to the collection. */
  onCreated: () => void;
  /** Another way to the first plant, shown on the species step beside the actions (US-BES-18, "Aus Datei importieren"). */
  entry?: ReactNode;
}) {
  const f = useFirstPlant(props.api, props.token);
  const skipRef = useRef<HTMLButtonElement>(null);
  const skip = useSkipWindow(props.onSkip, f.created !== null);
  useReturnFocus(skip.pending, skipRef);
  const waiting = skip.pending && f.created === null;
  return (
    <div ref={f.box}>
      <Stack>
        <PageHeader large headingId="today-title" title={ui("today")} />
        {waiting && <SkippedLine onUndo={skip.undo} from={skipRef} />}
        <div hidden={waiting} className={waiting ? undefined : "contents"}>
          {f.created !== null ? (
            <CreatedStep
              name={f.created.name}
              specimenId={f.created.id}
              api={props.api}
              token={props.token}
              onOpen={props.onCreated}
            />
          ) : (
            <Steps
              f={f}
              lookup={props.lookup}
              api={props.api}
              token={props.token}
              onChoosePlant={props.onChoosePlant}
              onSkip={skip.start}
              skipRef={skipRef}
              entry={props.entry}
            />
          )}
        </div>
      </Stack>
    </div>
  );
}
