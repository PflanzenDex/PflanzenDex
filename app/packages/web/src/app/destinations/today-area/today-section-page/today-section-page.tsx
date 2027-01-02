import { Suspense, useContext, type ReactNode } from "react";
import { HintsPage } from "@/collection";
import { TreatmentPageSkeleton, TreatmentStack } from "@/care";
import { WateringList } from "@/monitoring";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import {
  TODAY_SECTION,
  todaySectionTitle,
  type LinkTarget,
  type TodaySection,
} from "@/shared/patterns/navigation/navigation/navigation";
import { useTodayBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { SheetNoticeContext } from "@/shared/patterns/responsive/layer-sheet/layer-host/layer-host";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  HintsLayerSkeleton,
  TreatmentsLayerSkeleton,
  WateringLayerSkeleton,
} from "../today-area.skeleton";
import type { TodayTile } from "../today-area";
import table from "../today-area.de.json";

const t = texts(table);
type Token = () => Promise<string | undefined>;

/**
 * The content of the page of a list of "Heute": the hints of the area's own modules, and for the others the page the app
 * wired to its tile. A section with no page wired (a switched-off function) says so (F-0103, SG-NAV-09), and a locked
 * function says what opens it instead (US-ONB-05).
 */
function SectionBody(props: {
  section: TodaySection;
  api: string;
  token: Token;
  onOpen: (view: LinkTarget) => void;
  tiles: readonly TodayTile[] | undefined;
  toToday: () => void;
}): ReactNode {
  const { section, api, token } = props;
  if (section === TODAY_SECTION.hints)
    return (
      <Suspense fallback={<HintsLayerSkeleton />}>
        <HintsPage api={api} token={token} onOpen={props.onOpen} host />
      </Suspense>
    );
  const own = props.tiles?.find((tile) => tile.id === section);
  if (own) return own.page;
  return (
    <EmptySection
      text={t("page.none")}
      action={{ label: t("page.toToday"), onClick: props.toToday }}
    />
  );
}

/**
 * One list of "Heute" as a page pushed in its stack (US-QS-18, DS-58, SG-NAV-04): the name as the one heading, in the top bar
 * below `md`, and the chevron "Zurück zu Heute", which goes where system Back goes. A locked function shows its lock line with
 * the way to its lock page in place of the list (US-ONB-05, F-0103). "Behandlungen" and the page of one treatment
 * (`treatment`, US-BEH-01) are one stack of `care`, which owns their frames.
 */
export function TodaySectionPage(props: {
  section: TodaySection;
  treatment: string | null;
  api: string;
  token: Token;
  onOpen: (view: LinkTarget) => void;
  onPlan: () => void;
  tiles: readonly TodayTile[] | undefined;
}) {
  const back = useTodayBack();
  const notice = useContext(SheetNoticeContext)?.(props.section) ?? null;
  const title = todaySectionTitle(props.section);
  // The page "Gießen" owns its frame: its action "Alle n eintragen" stands in the top bar beside the title (WL-5).
  if (props.section === TODAY_SECTION.watering && !notice)
    return (
      <Suspense
        fallback={
          <FullView title={title} back={back}>
            <WateringLayerSkeleton />
          </FullView>
        }
      >
        <WateringList api={props.api} token={props.token} frame={{ title, back }} />
      </Suspense>
    );
  if (props.section === TODAY_SECTION.treatments && !notice) {
    const loading = (
      <FullView fallback title={title} back={back}>
        <TreatmentsLayerSkeleton />
      </FullView>
    );
    return (
      <Suspense fallback={props.treatment === null ? loading : <TreatmentPageSkeleton />}>
        <TreatmentStack
          api={props.api}
          token={props.token}
          treatment={props.treatment}
          title={title}
          back={back}
          onPlan={props.onPlan}
        />
      </Suspense>
    );
  }
  return (
    <FullView title={title} back={back}>
      {notice ? (
        <EmptyState
          compact
          level={2}
          title={notice.title}
          {...(notice.description ? { description: notice.description } : {})}
          action={notice.action}
        />
      ) : (
        <SectionBody {...props} toToday={back.onBack} />
      )}
    </FullView>
  );
}
