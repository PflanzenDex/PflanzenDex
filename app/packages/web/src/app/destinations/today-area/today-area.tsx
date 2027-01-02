import { Suspense, useEffect, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { LayerHost, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { HintsPage } from "@/collection";
import { PlanLayer, TreatmentsPage, TreatmentStack } from "@/care";
import { WateringList } from "@/monitoring";
import { SourceLink } from "@/pokedex";
import { SourceLinkContext } from "@/shared/patterns/elements/source-links/source-link-context";
import type { TodayItem } from "@pflanzendex/core";
import { OPENS, TodayPage, TodaySkeleton, type TodayDestination } from "@/today";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import {
  formerTodayAddress,
  TODAY_SECTION,
  todaySectionOf,
  treatmentIdOf,
  type LinkTarget,
  type TodaySection,
} from "@/shared/patterns/navigation/navigation/navigation";
import { TodayOverview } from "./today-overview/today-overview";
import { useTodayFollowsWrites } from "./today-follows-writes/today-follows-writes";
import { WateringView, useWateringFilter } from "./watering-view/watering-view";
import { TodaySectionPage } from "./today-section-page/today-section-page";
import { Stack } from "@/shared/patterns/layout/stack/stack";

type Token = () => Promise<string | undefined>;

/** Draws a tile of another module like the area's own: its count, its name and the page it opens. */
export type DrawTile = (count: number, label: string, section: TodaySection) => ReactNode;

/**
 * A tile of another module after the categories, with the content of its page (issue 1156, US-QS-18): the new plants of friends,
 * the anniversaries, the locked functions. `tile` renders nothing while there is nothing to show; the page stays reachable at its
 * address (`/today/<id>`) and says so when it has nothing (F-0103).
 */
export type TodayTile = {
  id: TodaySection;
  tile: (draw: DrawTile) => ReactNode;
  page: ReactNode;
};

/**
 * The destination "Heute" (US-QS-18): the date, a summary, the most urgent item of "Jetzt dran" (`today`) and one tile per
 * category. A tile opens its list as a page pushed in the stack of "Heute" (`/today/treatments|watering|hints|…`, DS-58): the open
 * treatments with planning and history (`care`), the watering (`monitoring`, US-MON-05) and the hints about incomplete plants
 * (`collection`). The app wires the modules (they do not know each other); the pages load as their own lazy parts, so the shell
 * does not carry them. Below 1024 px a page replaces the overview; from 1024 px it stands in the pane beside it. The former
 * addresses (`/today?sheet=treatments`, `/today#behandlungen`) lead to the page. "Behandlung planen" is the sheet `?sheet=plan`
 * above the page "Behandlungen" and stays mounted with the area.
 */
export function TodayArea(props: {
  api: string;
  token: Token;
  onOpen: (view: LinkTarget) => void;
  /**
   * The introduction around the overview (US-QS-16): the app wires it in, because the area must not import the shell
   * (the shell imports the routes). Without it the overview shows alone.
   */
  intro?: (sections: ReactNode, fallback: ReactNode) => ReactNode;
  /** Tiles of other modules with their pages (issue 1156), wired by the app. */
  tiles?: readonly TodayTile[];
  /** The line under the title that holds the achievement notice, in the place of the summary (F-0070), wired by the app. */
  notice?: ReactNode;
  /**
   * A notice at the top of the further tasks, wired by the app (issue 2702): the banner "Neu in PflanzenDéx". It stands in the
   * one scroll region of the page with the tasks and takes its room from it, so the frame does not scroll next to the list.
   */
  lead?: ReactNode;
  /**
   * Tasks that point into a function the page calls locked are left out (US-QS-32, F-0099), wired by the app, which knows the
   * lock states. Without it every task shows.
   */
  withheld?: (item: TodayItem) => boolean;
}) {
  usePreloadParts();
  // The list follows every write that changes what it derives from, wherever it is made (SG-FEED-01).
  useTodayFollowsWrites();
  // The layer `plan` is the planning sheet of the treatments (`PlanLayer`, its address value is `plan`).
  const plan = useLayer("plan");
  // The rows that open a view go there; the lists of "Heute" are links to their pages (`TodayRow`).
  const navigate = useNavigate();
  const open = (d: TodayDestination) => {
    const to = OPENS[d];
    if ("view" in to) props.onOpen(to.view);
    else if ("address" in to) void navigate(to.address);
  };
  const { pathname, search, hash } = useLocation();
  const wide = useIsLg();
  const former = formerTodayAddress(pathname, search, hash);
  const treatment = treatmentIdOf(pathname);
  // The page of one treatment belongs to "Behandlungen" (US-BEH-01, DS-58).
  const section = treatment === null ? todaySectionOf(pathname) : TODAY_SECTION.treatments;
  if (former !== null) return <Navigate to={former} replace state={{ keepFocus: true }} />;
  const page = section ? (
    <TodaySectionPage
      treatment={treatment}
      section={section}
      api={props.api}
      token={props.token}
      onOpen={props.onOpen}
      onPlan={plan.openLayer}
      tiles={props.tiles}
    />
  ) : null;
  const overview = props.intro ? (
    props.intro(<Tasks {...props} open={open} />, <TodaySkeleton />)
  ) : (
    <Tasks {...props} open={open} />
  );
  return (
    <SourceLinkContext.Provider value={SourceLink}>
      <LayerHost className="min-h-0" {...(wide && page ? { page } : {})}>
        {/* The blocks of "Heute" (the notes, the tasks, the hint) stand apart by the stack (SG-SHAPE-07). */}
        <Stack fill>
          <Suspense fallback={<TodaySkeleton />}>{page && !wide ? page : overview}</Suspense>
        </Stack>
        <PlanLayer api={props.api} token={props.token} />
      </LayerHost>
    </SourceLinkContext.Provider>
  );
}

/**
 * Requests the chunks of the parts of "Heute" together (US-QS-14, issue 1697). Their lazy pages otherwise load one after
 * another, and each count starts only when its chunk is there, so the counts would arrive one after another too. A failed
 * chunk is requested again by the render, which shows its error (P-10), so the preload itself stays quiet.
 */
function usePreloadParts() {
  useEffect(() => {
    void Promise.all([
      TreatmentsPage.load(),
      TreatmentStack.load(),
      WateringList.load(),
      HintsPage.load(),
      TodayPage.load(),
    ]).catch(() => undefined);
  }, []);
}

/**
 * The overview of the day. With the address `?tasks=watering` the day is narrowed to the watering tasks: the page shows them with
 * a notice and a way back to the whole day (US-QS-26).
 */
function Tasks(props: {
  api: string;
  token: Token;
  onOpen: (view: LinkTarget) => void;
  open: (d: TodayDestination) => void;
  tiles?: readonly TodayTile[] | undefined;
  notice?: ReactNode;
  lead?: ReactNode;
  withheld?: ((item: TodayItem) => boolean) | undefined;
}) {
  const { api, token } = props;
  const watering = useWateringFilter();
  // The counts come from the same requests and keys as the lists on the pages: both share one copy and a write updates both.
  // Each module hands its count over (`count`); the app nests them, the modules do not know each other.
  return watering ? (
    <WateringView api={api} token={token} />
  ) : (
    <Suspense fallback={<TodaySkeleton />}>
      <TodayOverview
        api={api}
        token={token}
        onOpen={props.onOpen}
        open={props.open}
        {...(props.tiles ? { tiles: props.tiles } : {})}
        {...(props.notice ? { notice: props.notice } : {})}
        {...(props.lead !== undefined ? { lead: props.lead } : {})}
        {...(props.withheld ? { withheld: props.withheld } : {})}
      />
    </Suspense>
  );
}
