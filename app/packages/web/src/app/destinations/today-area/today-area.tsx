import { Suspense, useEffect, type ReactNode } from "react";
import { useNavigate } from "react-router";
import {
  LayerHost,
  LayerSheet,
  useLayer,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { HintsPage } from "@/collection";
import { PlanLayer, TreatmentsPage } from "@/care";
import { WateringList } from "@/monitoring";
import type { TodayItem } from "@pflanzendex/core";
import { OPENS, TodayPage, TodaySkeleton, type TodayDestination } from "@/today";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  HintsLayerSkeleton,
  TreatmentsLayerSkeleton,
  WateringLayerSkeleton,
} from "./today-area.skeleton";
import type { LinkTarget } from "@/shared/patterns/navigation/navigation/navigation";
import { TodayOverview } from "./today-overview/today-overview";
import { useFormerAnchors } from "./former-anchors/former-anchors";
import { useTodayFollowsWrites } from "./today-follows-writes/today-follows-writes";
import { WateringView, useWateringFilter } from "./watering-view/watering-view";
import table from "./today-area.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** Draws a tile of another module like the area's own: its count, its name and the layer it opens. */
export type DrawTile = (count: number, label: string, layer: string) => ReactNode;

/**
 * A tile of another module after the categories, with its layer (issue 1156): the new plants of friends, the locked
 * functions. `tile` renders nothing while there is nothing to show.
 */
export type TodayTile = {
  id: string;
  tile: (draw: DrawTile) => ReactNode;
  layer: ReactNode;
};

/**
 * The destination "Heute" as one screen (US-QS-18): the date, a summary, the most urgent item of "Jetzt dran" (`today`)
 * and one tile per category. A tile opens its items as a layer above the overview (`?sheet=treatments|watering|hints`):
 * the open treatments with planning and history (`care`), the watering (`monitoring`, US-MON-05) and the hints about
 * incomplete plants (`collection`). The app wires the modules (they do not know each other); the layers load as their
 * own lazy parts, so the shell does not carry them. The former anchors (`/today#behandlungen`) open the layer.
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
  /** Tiles of other modules with their layers (issue 1156), wired by the app. */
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
  useFormerAnchors();
  usePreloadParts();
  // The list follows every write that changes what it derives from, wherever it is made (SG-FEED-01).
  useTodayFollowsWrites();
  // The layer `plan` is the planning layer of the treatments (`PlanLayer`, its address value is `plan`).
  const plan = useLayer("plan");
  // The rows that open a layer of the page open it themselves (`TodayRow`, from the row's element); the others go to a view.
  const navigate = useNavigate();
  const open = (d: TodayDestination) => {
    const to = OPENS[d];
    if ("view" in to) props.onOpen(to.view);
    else if ("address" in to) void navigate(to.address);
  };
  return (
    <LayerHost className="min-h-0" contentClassName="gap-4">
      <Suspense fallback={<TodaySkeleton />}>
        {props.intro ? (
          props.intro(<Tasks {...props} open={open} plan={plan.openLayer} />, <TodaySkeleton />)
        ) : (
          <Tasks {...props} open={open} plan={plan.openLayer} />
        )}
      </Suspense>
    </LayerHost>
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
      WateringList.load(),
      HintsPage.load(),
      TodayPage.load(),
    ]).catch(() => undefined);
  }, []);
}

/**
 * The overview of the day with the layers of its categories. With the address `?tasks=watering` the day is narrowed to the
 * watering tasks: the page shows them with a notice and a way back to the whole day (US-QS-26).
 */
function Tasks(props: {
  api: string;
  token: Token;
  onOpen: (view: LinkTarget) => void;
  open: (d: TodayDestination) => void;
  /** Opens the planning layer above the layer Behandlungen (US-QS-18). */
  plan: () => void;
  tiles?: readonly TodayTile[] | undefined;
  notice?: ReactNode;
  lead?: ReactNode;
  withheld?: ((item: TodayItem) => boolean) | undefined;
}) {
  const { api, token } = props;
  const watering = useWateringFilter();
  // The counts come from the same requests and keys as the lists in the layers: both share one copy and a write
  // updates both. Each module hands its count over (`count`); the app nests them, the modules do not know each other.
  return (
    <>
      {watering ? (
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
      )}
      <LayerSheet id="treatments" title={t("name.treatments")}>
        <InLayer skeleton={<TreatmentsLayerSkeleton />}>
          <TreatmentsPage api={api} token={token} host onPlan={props.plan} />
        </InLayer>
      </LayerSheet>
      <LayerSheet id="watering" title={t("name.watering")}>
        <InLayer skeleton={<WateringLayerSkeleton />}>
          <WateringList api={api} token={token} />
        </InLayer>
      </LayerSheet>
      <LayerSheet id="hints" title={t("name.hints")}>
        <InLayer skeleton={<HintsLayerSkeleton />}>
          <HintsPage api={api} token={token} onOpen={props.onOpen} host />
        </InLayer>
      </LayerSheet>
      <PlanLayer api={api} token={token} />
      {props.tiles?.map((x) => (
        <Suspense key={x.id} fallback={null}>
          {x.layer}
        </Suspense>
      ))}
    </>
  );
}

/**
 * The content of a layer loads on its own: while its part is on its way the layer shows its skeleton, in the shape of
 * the layer's content (US-QS-14, DS-52).
 */
function InLayer(props: { skeleton: ReactNode; children: ReactNode }) {
  return <Suspense fallback={props.skeleton}>{props.children}</Suspense>;
}
