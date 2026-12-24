import { milestoneTreeOf, type Ownership, type PokedexTree } from "@pflanzendex/core";
import { useCallback } from "react";
import {
  ReportCount,
  useCountedAdd,
  type ReportActions,
} from "@/shared/patterns/navigation/page-header/add-action/add-action";
import { CollectorCardsLayer } from "../pokedex-cards/collector-cards-layer/collector-cards-layer";
import { LayerOpener, LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import { SCREEN_STALE_TIME, useRequest } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { Browse } from "../pokedex-browse/pokedex-browse";
import { loadOwnership, OWNERSHIP_KEY } from "../caught/ownership-api";
import { MilestonesSkeleton, PokedexPageSkeleton, ProgressSkeleton } from "./pokedex-page.skeleton";
import { PROGRESS_LAYER, ProgressDetail, ProgressLine } from "../collector-rank/collector-rank";
import { loadTree, TREE_KEY } from "../collector-rank/tree-api";
import { Milestones, MILESTONES_LAYER } from "../milestones/milestones";
import { NewlyCaught } from "../caught/newly-caught/newly-caught";
import { Unidentified } from "./unidentified/unidentified";
import table from "./pokedex-page.de.json";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);
const CARDS_LAYER = "cards";
const UNCOUNTED_LAYER = "uncounted";

/** Set when a destination shows this page below its own title (US-QS-14): its bar takes the "+" (SG-HEAD-05). */
type Host = { onActions?: ReportActions };

/**
 * The species the account has caught (US-POK-06) on one screen (US-QS-22): derived from the active specimens, never
 * stored (P-01). The screen holds the progress row, the search with "Filter" and a page of compact entries; the
 * progress, the milestones, the filters, the details of a species, the collector cards and the specimens that do not
 * count yet are layers. Species caught since the last visit are announced above the progress until the keeper confirms
 * (US-POK-12).
 */
export function PokedexPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  /** Link from the details to the species profile; the app wires it to the catalog (US-POK-09). */
  onOpenSpecies?: (id: string) => void;
  /** The destination "Sammlung" shows the page below its title: the heading is then a section name (US-QS-14). */
  host?: Host;
  /** Adds a plant, which catches its species: the "+" of the bar (SG-HEAD-05). */
  onAdd?: () => void;
}) {
  const { api, token, onOpenSpecies, host } = props;
  const load = useCallback((t: string) => loadOwnership(api, t), [api]);
  const add = useCountedAdd({ report: host?.onActions, label: ui("add"), onAdd: props.onAdd });
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <LoadFrame
        queryKey={OWNERSHIP_KEY}
        token={token}
        load={load}
        loadingText={ui("loading")}
        {...(host ? {} : { heading: ui("heading") })}
        loadingFallback={<PokedexPageSkeleton label={ui("loading")} />}
        onFailed={add.setFailed}
      >
        {(ownership: Ownership) => (
          <section aria-labelledby="pokedex-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
            <Stack dense fill>
              <ReportCount count={ownership.caught.length} onChange={add.setCount} />
              {host ? (
                <h2 id="pokedex-title" className="sr-only">
                  {ui("sectionHeading")}
                </h2>
              ) : (
                <PageHeader
                  headingId="pokedex-title"
                  title={ui("heading")}
                  {...(add.actions ? { actions: add.actions } : {})}
                />
              )}
              <NewlyCaught api={api} token={token} caught={ownership.caught} />
              <ProgressLine
                api={api}
                token={token}
                caught={ownership.caught}
                uncounted={ownership.unidentified.length}
              />
              <Browse
                caught={ownership.caught}
                level={host ? 3 : 2}
                plants={{ api, token }}
                {...(onOpenSpecies ? { onOpenSpecies } : {})}
              />
              <Layers api={api} token={token} ownership={ownership} />
            </Stack>
          </section>
        )}
      </LoadFrame>
    </div>
  );
}

type LayerProps = {
  api: string;
  token: () => Promise<string | undefined>;
  ownership: Ownership;
};

/**
 * The sheet "Fortschritt" (US-QS-32): the rank card and both entries share one frame, so they appear together, never one before
 * the other (SG-FEED-05). The entries stay reachable when the tree fails (P-09, P-10).
 */
function ProgressSheet({ api, token, ownership }: LayerProps) {
  const load = useCallback((t: string) => loadTree(api, t), [api]);
  const tree = useRequest({ queryKey: TREE_KEY, token, load, staleTime: SCREEN_STALE_TIME });
  const entries = (
    <>
      <LayerOpener id={CARDS_LAYER}>{ui("cardsOpener")}</LayerOpener>
      {ownership.unidentified.length > 0 ? (
        <LayerOpener id={UNCOUNTED_LAYER}>
          {ui("uncountedOpener", { count: ownership.unidentified.length })}
        </LayerOpener>
      ) : null}
    </>
  );
  return (
    <LayerSheet id={PROGRESS_LAYER} title={ui("progressTitle")}>
      <Stack>
        <LoadFrame
          queryKey={TREE_KEY}
          token={token}
          load={load}
          staleTime={SCREEN_STALE_TIME}
          loadingText={ui("progressLoading")}
          skeletonAtOnce
          loadingFallback={
            <ProgressSkeleton
              label={ui("progressLoading")}
              openers={ownership.unidentified.length > 0 ? 3 : 2}
            />
          }
        >
          {(loaded: PokedexTree | null) => (
            <>
              <ProgressDetail caught={ownership.caught} tree={loaded} />
              {entries}
            </>
          )}
        </LoadFrame>
        {tree.status === "error" ? entries : null}
      </Stack>
    </LayerSheet>
  );
}

/** The sheet "Meilensteine" (US-QS-15, US-QS-32): it opens at full height, so the loaded list neither moves it nor ends inside a row. */
function MilestonesSheet({ api, token, ownership }: LayerProps) {
  const load = useCallback((t: string) => loadTree(api, t), [api]);
  return (
    <LayerSheet id={MILESTONES_LAYER} title={ui("milestonesTitle")} fullHeight>
      <LoadFrame
        queryKey={TREE_KEY}
        token={token}
        load={load}
        staleTime={SCREEN_STALE_TIME}
        loadingText={ui("progressLoading")}
        skeletonAtOnce
        loadingFallback={<MilestonesSkeleton label={ui("progressLoading")} />}
      >
        {(tree: PokedexTree | null) => (
          <Milestones
            caught={ownership.caught}
            tree={tree ? milestoneTreeOf(tree.species) : null}
          />
        )}
      </LoadFrame>
    </LayerSheet>
  );
}

/** The layers of the progress, its milestones, the collector cards and the specimens that do not count yet (US-QS-22). */
function Layers(props: LayerProps) {
  return (
    <>
      <ProgressSheet {...props} />
      <MilestonesSheet {...props} />
      <CollectorCardsLayer
        id={CARDS_LAYER}
        title={ui("cardsTitle")}
        api={props.api}
        token={props.token}
      />
      <LayerSheet id={UNCOUNTED_LAYER} title={ui("uncountedTitle")}>
        <Unidentified specimens={props.ownership.unidentified} />
      </LayerSheet>
    </>
  );
}
