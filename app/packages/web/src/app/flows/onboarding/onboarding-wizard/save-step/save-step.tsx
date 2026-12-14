import { Suspense, useRef, type ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";
import {
  lightNeedUnknown,
  speciesDisplayName,
  type LightZone,
  type Species,
} from "@pflanzendex/core";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton } from "@/shared/ui/skeleton";
import {
  CreateMore,
  MarkerSection,
  type CreateFields,
  type MarkerSectionProps,
} from "@/collection";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import { ZoneField, derivedZone } from "./zone-field/zone-field";
import table from "./save-step.de.json";

const ui = texts(table);

/** A block of the field's size while the section's chunk arrives; it shows after the delay (DS-57, issue 1726). */
function FieldSkeleton(props: { className?: string }) {
  return (
    <DelayedSkeleton>
      <Skeleton className={props.className ?? "h-20 w-full"} />
    </DelayedSkeleton>
  );
}

/** The refusal of the save as text; a key conflict of the create also offers "Hinweis schließen" (US-QS-03, P-10). */
function SaveRefusal(props: { text: string; dismiss: (() => void) | undefined }) {
  return (
    <p role="alert">
      {props.text}
      <RefusalClose error={{ dismiss: props.dismiss }} />
    </p>
  );
}

/** The marker section arrives with its own chunk (issue 1638): a block of the field's size meanwhile. */
function MarkerPart(props: {
  species: Species;
  marker: Omit<MarkerSectionProps, "speciesId" | "speciesName">;
}) {
  const { species, marker } = props;
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <MarkerSection
        key={species.id}
        form={marker.form}
        api={marker.api}
        token={marker.token}
        refusal={marker.refusal}
        report={marker.report}
        speciesId={species.id}
        speciesName={speciesDisplayName(species)}
      />
    </Suspense>
  );
}

/** What step 2 takes from the flow. */
interface SaveStepProps {
  species: Species;
  zones: readonly LightZone[] | null;
  /** The German reason the zones could not be read or made: the zone block shows it with a retry (issue 2098). */
  zonesError?: string | null;
  /** Loads the zones again after `zonesError` (US-ONB-01, issue 2098). */
  onRetryZones?: () => void;
  /** Empty = the zone derived from the species. */
  zoneId: string;
  onZone: (id: string) => void;
  error: string | null;
  /** Frees the key of a key conflict and clears `error`: "Hinweis schließen" shows only with it (US-QS-03). */
  dismiss?: (() => void) | undefined;
  /**
   * The marker of a further plant (US-BES-03, US-QS-15): its section reads the rule of the species and reports it to
   * the flow, which enables the save with it (issue 1638).
   */
  marker?: Omit<MarkerSectionProps, "speciesId" | "speciesName">;
  /** More fields of the step, e.g. the suggested place of a further plant. */
  children?: ReactNode;
  /**
   * The further fields of a further plant unfold in place behind "Mehr Angaben" (F-0194, SG-FORM-04): the cutting, the
   * catch date and, for a species that names a light need, the light need itself (Q-119). It takes the form of the flow,
   * which keeps what the keeper entered. Without it the step is the one of the first plant: the light need always shows.
   */
  further?: { form: UseFormReturn<CreateFields> };
  /** "Schritt n von m": said once, by the focused heading (US-ACC-03, issue 1612). */
  stepLabel?: string;
}

/**
 * Step 2 of the first plant (US-ONB-01): the light need is prefilled from the species as a value to change, never as
 * a question. Empty value = derived, so nothing derived is stored (P-01). With `further` (a further plant, US-QS-32)
 * the step shows the light need only when the species names no value (Q-119); the other fields unfold in place.
 */
export function SaveStep(props: SaveStepProps) {
  const { species, zones } = props;
  const derived = zones ? derivedZone(species, zones) : null;
  const heading = useRef<HTMLHeadingElement>(null);
  // The retry button leaves the screen when it is pressed: the focus goes to the step's heading, not to the body (issue 2098).
  const retry = () => {
    heading.current?.focus();
    props.onRetryZones?.();
  };
  // A value of the species is taken over and sits behind "Mehr Angaben"; a species without one, the reason of a failed
  // read of the zones (it must not hide, P-10) and the first plant keep the field on the step (Q-119).
  const named = !lightNeedUnknown(species);
  const inGroup = props.further !== undefined && named && !props.zonesError;
  const zoneBlock = (
    <ZoneField
      zones={zones}
      derived={derived}
      zoneId={props.zoneId}
      onZone={props.onZone}
      zonesError={props.zonesError}
      onRetryZones={retry}
      hint={ui(!props.further ? "hint" : named ? "hintTaken" : "hintNone")}
    />
  );
  return (
    <section className="flex flex-col gap-3">
      <h2 ref={heading} tabIndex={-1} className="text-base font-semibold">
        {props.stepLabel && <span className="sr-only">{`${props.stepLabel}:`}</span>}
        {props.stepLabel && " "}
        {ui("title")}
      </h2>
      <p className="m-0">
        <i>{species.latinName}</i>
        {species.germanName ? ` (${species.germanName})` : ""}
      </p>
      {props.marker && <MarkerPart species={species} marker={props.marker} />}
      {!inGroup && zoneBlock}
      {props.children}
      {props.further && (
        // The group arrives with its own chunk: a block of a closed group's size meanwhile.
        <Suspense fallback={<FieldSkeleton className="h-11 w-full" />}>
          <CreateMore
            form={props.further.form}
            light={inGroup ? <div className="flex flex-col gap-3">{zoneBlock}</div> : null}
            forced={props.zoneId !== ""}
          />
        </Suspense>
      )}
      {props.error && <SaveRefusal text={props.error} dismiss={props.dismiss} />}
    </section>
  );
}
