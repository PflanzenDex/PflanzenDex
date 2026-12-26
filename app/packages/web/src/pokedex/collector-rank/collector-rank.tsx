import type { CSSProperties } from "react";
import { useCallback } from "react";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import {
  collectorProgress,
  milestoneTreeOf,
  treeTotalsOf,
  type CaughtSpecies,
  type CollectorRank as Rank,
  type PokedexTree,
  type TreeTotals,
} from "@pflanzendex/core";
import { SCREEN_STALE_TIME, useRequest } from "../../shared/data";
import { MilestonesOpener } from "../milestones/milestones";
import { loadTree, TREE_KEY } from "./tree-api";
import table from "./collector-rank.de.json";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { CARDS_PATH, PROGRESS_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

const ui = texts(table);
const plural = plurals(table);

/** The text key of each rank: the keys of a message table are camelCase (FR-QG-26). */
const RANK_KEY: Record<Rank, keyof typeof table> = {
  seedling: "seedling",
  sapling: "sapling",
  young_plant: "youngPlant",
  bloomer: "bloomer",
  treetop: "treetop",
  botanist: "botanist",
};
const rankText = (rank: Rank) => ui(RANK_KEY[rank]);

/** Species caught outside the tree: named as not counted yet, so they do not vanish (US-POK-10, P-10). */
const notInTree = (count: number) =>
  count === 1 ? ui("notInTreeOne") : ui("notInTreeMany", { count });

/**
 * Collector rank and progress (US-POK-10), derived from the number of caught species. With a tree the rank and "N / M"
 * count the caught species of the tree (owner decision 2026-11-07); totals and orders come from the tree (US-POK-03).
 * While it does not exist they show as unknown (P-08, P-10).
 */
export function CollectorRank(props: { caught: number; tree?: TreeTotals | null }) {
  const p = collectorProgress(props.caught, props.tree ?? null);
  const { species, orders } = p;
  const total = species.total === null ? ui("unknown") : String(species.total);
  // Without the tree the total is unknown: the count names the caught species and says so, never "von unbekannt" (P-08).
  const count =
    species.total === null
      ? plural.counted("unknownTotal", species.caught)
      : species.percent === null
        ? ui("countWithoutPercent", { caught: species.caught, total })
        : ui("countWithPercent", { caught: species.caught, total, percent: species.percent });
  return (
    <section aria-label={ui("sectionLabel")} className="rounded-lg border p-3">
      <TextPair>
        <p className="text-base font-semibold">{rankText(p.rank)}</p>
        <p>{count}</p>
        {p.notInTree !== null && p.notInTree > 0 ? <p>{notInTree(p.notInTree)}</p> : null}
        {p.next ? (
          <>
            <div
              role="progressbar"
              aria-label={ui("progressTo", { rank: rankText(p.next.rank) })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(p.fraction * 100)}
              className="h-2 overflow-hidden rounded bg-muted"
            >
              <span
                className="block h-full w-[calc(var(--value)*1%)] bg-primary"
                style={{ "--value": p.fraction * 100 } as CSSProperties}
              />
            </div>
            <p>{ui("remaining", { remaining: p.next.remaining, rank: rankText(p.next.rank) })}</p>
          </>
        ) : (
          <p>{ui("topRank")}</p>
        )}
        <p>
          {orders.total === null || orders.discovered === null
            ? ui("ordersUnknown")
            : ui("orders", { discovered: orders.discovered, total: orders.total })}
        </p>
        {p.treeState === "missing" && <p className="text-sm">{ui("treeMissing")}</p>}
      </TextPair>
    </section>
  );
}

/**
 * The two rows above the species (US-QS-22, US-QS-32, SG-NAV-04): the rank, whose row leads to the page "Fortschritt", and
 * "Sammlerkarten", whose row leads to the cards with their number. The rank itself can still change once the tree arrives,
 * because it comes from the tree's count of species, and the number of cards is that count; without the tree the row has no
 * number (P-08). Species that do not count yet are named on the row of the rank, so they do not vanish (P-10).
 *
 * The row of the rank is as high as two lines with and without that line: the loading picture cannot know whether it
 * comes, so the rows under it would move (SG-STATE-02, issue 3272).
 */
export function TopicRows(props: { caught: number; uncounted: number; tree?: TreeTotals | null }) {
  const p = collectorProgress(props.caught, props.tree ?? null);
  const uncounted =
    props.uncounted === 1 ? ui("uncountedOne") : ui("uncountedMany", { count: props.uncounted });
  return (
    <GroupedList>
      <GroupedRow
        dense
        to={PROGRESS_PATH}
        linkState={pushedState()}
        title={
          // Without the second line the name takes the room of both and stands in its middle.
          <span className={props.uncounted === 0 ? "flex min-h-12 items-center" : undefined}>
            <span>
              {rankText(p.rank)} {/* The row says what it opens for screen readers (US-QS-32). */}
              <span className="sr-only">{ui("rowOpens")}</span>
            </span>
          </span>
        }
        meta={props.uncounted === 0 ? undefined : uncounted}
      />
      <GroupedRow
        dense
        to={CARDS_PATH}
        linkState={pushedState()}
        title={ui("cards")}
        trailing={props.tree?.speciesTotal}
      />
    </GroupedList>
  );
}

/** The keys of the caught species, as the tree totals count them (US-POK-10). */
const caughtKeys = (caught: readonly CaughtSpecies[]) => new Set(caught.map((c) => c.species));

/**
 * The rows (US-QS-22) with the totals of the tree once it is there (US-POK-10). Until then, or when the tree cannot be
 * read, the rank counts the caught species alone and the page "Fortschritt" says why (P-08, P-10).
 */
export function ProgressLine(props: {
  api: string;
  token: () => Promise<string | undefined>;
  caught: readonly CaughtSpecies[];
  uncounted: number;
}) {
  const { api, token, caught, uncounted } = props;
  const load = useCallback((t: string) => loadTree(api, t), [api]);
  const tree = useRequest({ queryKey: TREE_KEY, token, load, staleTime: SCREEN_STALE_TIME });
  const totals =
    tree.status === "ready" && tree.value
      ? treeTotalsOf(tree.value.species, caughtKeys(caught))
      : null;
  return <TopicRows caught={caught.length} uncounted={uncounted} tree={totals} />;
}

/**
 * The rank of the tree and the row of the milestones (US-POK-10, US-POK-11); `null` = the tree is not built yet (P-08).
 * The milestones themselves are their own page.
 */
export function ProgressDetail(props: {
  caught: readonly CaughtSpecies[];
  tree: PokedexTree | null;
}) {
  const { caught, tree } = props;
  return (
    <>
      <CollectorRank
        caught={caught.length}
        tree={tree ? treeTotalsOf(tree.species, caughtKeys(caught)) : null}
      />
      <MilestonesOpener caught={caught} tree={tree ? milestoneTreeOf(tree.species) : null} />
    </>
  );
}
