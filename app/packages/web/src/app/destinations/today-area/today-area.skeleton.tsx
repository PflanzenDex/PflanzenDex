import { HintsPageSkeleton } from "@/collection";
import { OpenTreatmentsSkeleton, TreatmentPageSkeleton } from "@/care";
import { WateringListSkeleton } from "@/monitoring";
import { TodaySkeleton } from "@/today";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import {
  TODAY_SECTION,
  todaySectionOf,
  todaySectionTitle,
  treatmentIdOf,
} from "@/shared/patterns/navigation/navigation/navigation";
import { useTodayBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { texts } from "@/shared/lib/text-rules/texts";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import type { ReactNode } from "react";
import table from "./today-area.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/** A layer's skeleton that carries the one loading status; it shows after the delay (DS-57). */
function LayerSkeleton(props: { label: string; children: ReactNode }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={props.label} className="min-w-0">
        <Stack>{props.children}</Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}

/** The layer "Behandlungen" while its part loads: the switch of open and done, then two open treatments (US-QS-14, DS-52). */
export function TreatmentsLayerSkeleton() {
  return (
    <LayerSkeleton label={t("layer.treatments")}>
      <Skeleton className="h-13 w-full rounded-full" />
      <OpenTreatmentsSkeleton />
    </LayerSkeleton>
  );
}

/** The layer "Gießen" while its part loads: the rows of the watering list (US-QS-14, DS-52). */
export function WateringLayerSkeleton() {
  return <WateringListSkeleton label={t("layer.watering")} />;
}

/** The layer "Fehlt noch" while its part loads: the hint cards (US-QS-14, DS-52). */
export function HintsLayerSkeleton() {
  return (
    <DelayedSkeleton>
      <HintsPageSkeleton label={t("layer.hints")} host />
    </DelayedSkeleton>
  );
}

/** The lists of "Heute" that are lists of the area; the other sections are pages the app wires, with a shape of their own. */
const SECTION_LAYER = {
  [TODAY_SECTION.treatments]: TreatmentsLayerSkeleton,
  [TODAY_SECTION.watering]: WateringLayerSkeleton,
  [TODAY_SECTION.hints]: HintsLayerSkeleton,
};

type ListSection = keyof typeof SECTION_LAYER;

/** A page of "Heute" until the area's code is there: as `TodayArea` shows it, below `lg` alone, from `lg` beside "Heute". */
function PageWaiting({ page }: { page: ReactNode }) {
  const wide = useIsLg();
  return (
    <LayerHost placeholder className="min-h-0" {...(wide ? { page } : {})}>
      <Stack fill>{wide ? <TodaySkeleton /> : page}</Stack>
    </LayerHost>
  );
}

function SectionPageWaiting({ section }: { section: ListSection }) {
  const back = useTodayBack();
  const Layer = SECTION_LAYER[section];
  return (
    <PageWaiting
      page={
        <FullView fallback title={todaySectionTitle(section)} back={back}>
          <Layer />
        </FullView>
      }
    />
  );
}

/**
 * The route's fallback of the page of a list of "Heute" (`/today/<section>`, US-QS-18, US-QS-14, issue 1697): its h1, its way
 * back and the skeleton of its list; and that of the page of one treatment (US-BEH-01). `undefined` for a section that is no
 * list of the area, and for any other address.
 */
export function todaySectionFallback(pathname: string): ReactNode | undefined {
  if (treatmentIdOf(pathname) !== null) return <PageWaiting page={<TreatmentPageSkeleton />} />;
  const section = todaySectionOf(pathname);
  if (section === null || !(section in SECTION_LAYER)) return undefined;
  return <SectionPageWaiting section={section as ListSection} />;
}
