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
import { MoreFields } from "@/shared/ui/form.more-fields";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import { ZoneField, derivedZone } from "./zone-field/zone-field";
import table from "./save-step.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SpeciesNameInline } from "@/shared/species-name/species-name";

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
    <Banner variant="error" onDismiss={props.dismiss}>
      {props.text}
    </Banner>
  );
}

/** The marker section arrives with its own chunk (issue 1638): a block of the field's size meanwhile. */
function MarkerPart(props: {
  species: Species;
  marker: Omit<MarkerSectionProps, "speciesId" | "speciesName" | "scientific">;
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
        scientific={species.latinName}
      />
    </Suspense>
  );
}

/**
 * The group "Mehr Angaben" of step 2: a further plant's cutting and catch date with the light need of a species that names a
 * value (`light`, Q-119), or, for the first plant, the light need alone. Without `light` the first plant has no group.
 */
function MoreGroup(props: {
  further: { form: UseFormReturn<CreateFields> } | undefined;
  light: ReactNode;
  /** A zone the keeper chose sits in the group: it stays open (P-10). */
  forced: boolean;
}) {
  const { further, light, forced } = props;
  if (further)
    return (
      // The group arrives with its own chunk: a block of a closed group's size meanwhile.
      <Suspense fallback={<FieldSkeleton className="h-11 w-full" />}>
        <CreateMore form={further.form} light={light} forced={forced} />
      </Suspense>
    );
  return light ? <MoreFields forced={forced}>{light}</MoreFields> : null;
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
   * which keeps what the keeper entered. Without it the step is the one of the first plant: it has no cutting and no catch
   * date, and "Mehr Angaben" holds the light need of a species that names a value.
   */
  further?: { form: UseFormReturn<CreateFields> };
  /** "Schritt n von m": said once, by the focused heading (US-ACC-03, issue 1612). */
  stepLabel?: string;
}

/**
 * Step 2 of the first plant (US-ONB-01): the light need is prefilled from the species as a value to change, never as
 * a question. Empty value = derived, so nothing derived is stored (P-01). The step shows the light need only when the
 * species names no value (Q-119), for the first plant and for a further plant (US-QS-32) alike; a value of the species
 * sits behind "Mehr Angaben", and a further plant's other fields unfold there in place. Both callers draw a step line with
 * the title above the step, so its heading is for the screen reader and the focus only (US-QS-32, issue 3284).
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
  // A value of the species is taken over and sits behind "Mehr Angaben"; a species without one and the reason of a failed
  // read of the zones (it must not hide, P-10) keep the field on the step (Q-119).
  const named = !lightNeedUnknown(species);
  const inGroup = named && !props.zonesError;
  const zoneBlock = (
    <ZoneField
      zones={zones}
      derived={derived}
      zoneId={props.zoneId}
      onZone={props.onZone}
      zonesError={props.zonesError}
      onRetryZones={retry}
      hint={ui(named ? "hintTaken" : "hintNone")}
    />
  );
  return (
    <section>
      <Stack>
        <h2 ref={heading} tabIndex={-1} className="sr-only">
          {props.stepLabel && <span className="sr-only">{`${props.stepLabel}:`}</span>}
          {props.stepLabel && " "}
          {ui("title")}
        </h2>
        <p className="m-0">
          <SpeciesNameInline scientific={species.latinName} german={species.germanName} />
        </p>
        {props.marker && <MarkerPart species={species} marker={props.marker} />}
        {!inGroup && zoneBlock}
        {props.children}
        <MoreGroup
          further={props.further}
          light={inGroup ? <Stack>{zoneBlock}</Stack> : null}
          forced={props.zoneId !== ""}
        />
        {props.error && <SaveRefusal text={props.error} dismiss={props.dismiss} />}
      </Stack>
    </section>
  );
}
