import { useCallback } from "react";
import { milestoneTreeOf, type Ownership, type PokedexTree } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useProgressBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { SCREEN_STALE_TIME, useRequest } from "../../../shared/data";
import { loadOwnership, OWNERSHIP_KEY } from "../../caught/ownership-api";
import { loadTree, TREE_KEY } from "../../collector-rank/tree-api";
import { Milestones } from "../milestones";
import { MilestonesSkeleton } from "../milestones.skeleton";
import table from "../milestones.de.json";

const ui = texts(table);

/** The page `/collection/milestones` (US-POK-11, Q-96), pushed from the page "Fortschritt"; its chevron leads back there. */
export function MilestonesPage(props: { api: string; token: () => Promise<string | undefined> }) {
  const { api, token } = props;
  const back = useProgressBack();
  const loadMine = useCallback((t: string) => loadOwnership(api, t), [api]);
  const loadTargets = useCallback((t: string) => loadTree(api, t), [api]);
  // Both load side by side: the inner frame then finds the tree in the cache instead of starting after the ownership.
  useRequest({ queryKey: TREE_KEY, token, load: loadTargets, staleTime: SCREEN_STALE_TIME });
  const skeleton = <MilestonesSkeleton label={ui("loading")} />;
  return (
    <FullView title={ui("title")} back={back}>
      <LoadFrame
        queryKey={OWNERSHIP_KEY}
        token={token}
        load={loadMine}
        loadingText={ui("loading")}
        loadingFallback={skeleton}
        skeletonAtOnce
      >
        {(ownership: Ownership) => (
          <LoadFrame
            queryKey={TREE_KEY}
            token={token}
            load={loadTargets}
            staleTime={SCREEN_STALE_TIME}
            loadingText={ui("loading")}
            loadingFallback={skeleton}
            skeletonAtOnce
          >
            {(tree: PokedexTree | null) => (
              <Milestones
                caught={ownership.caught}
                tree={tree ? milestoneTreeOf(tree.species) : null}
              />
            )}
          </LoadFrame>
        )}
      </LoadFrame>
    </FullView>
  );
}
