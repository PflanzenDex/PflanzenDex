import { useCallback } from "react";
import type { Ownership, PokedexTree } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { Section } from "@/shared/patterns/elements/section-label/section/section";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useSpeciesModeBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { SCREEN_STALE_TIME, useRequest } from "../../../shared/data";
import { loadOwnership, OWNERSHIP_KEY } from "../../caught/ownership-api";
import { Unidentified } from "../../pokedex-page/unidentified/unidentified";
import { ProgressDetail } from "../collector-rank";
import { loadTree, TREE_KEY } from "../tree-api";
import { ProgressSkeleton } from "./progress-page.skeleton";
import table from "./progress-page.de.json";

const ui = texts(table);

type Props = { api: string; token: () => Promise<string | undefined> };

/** The plants whose species is not known yet: a section below the rank, only when there are some (US-POK-06, Q-98). */
function Uncounted({ specimens }: { specimens: Ownership["unidentified"] }) {
  if (specimens.length === 0) return null;
  return (
    <Section label={ui("uncounted", { count: specimens.length })}>
      <Unidentified specimens={specimens} />
    </Section>
  );
}

/**
 * The rank card and the row of the milestones share one read, so they appear together, never one before the other
 * (SG-FEED-05). The plants that do not count yet stay reachable when the tree fails (P-09, P-10).
 */
function Content(props: Props & { ownership: Ownership }) {
  const { api, token, ownership } = props;
  const load = useCallback((t: string) => loadTree(api, t), [api]);
  const tree = useRequest({ queryKey: TREE_KEY, token, load, staleTime: SCREEN_STALE_TIME });
  const uncounted = <Uncounted specimens={ownership.unidentified} />;
  return (
    <PageSections>
      <LoadFrame
        queryKey={TREE_KEY}
        token={token}
        load={load}
        staleTime={SCREEN_STALE_TIME}
        loadingText={ui("loading")}
        skeletonAtOnce
        loadingFallback={
          <ProgressSkeleton label={ui("loading")} uncounted={ownership.unidentified.length} />
        }
      >
        {(loaded: PokedexTree | null) => (
          <>
            <ProgressDetail caught={ownership.caught} tree={loaded} />
            {uncounted}
          </>
        )}
      </LoadFrame>
      {tree.status === "error" ? uncounted : null}
    </PageSections>
  );
}

/**
 * The page `/collection/progress` (US-QS-32, US-POK-10, SG-NAV-04, issue 1855), pushed from the row of the rank on "Arten":
 * the rank card, the row of the milestones and the plants that do not count yet. It was the sheet "Fortschritt" before.
 */
export function ProgressPage({ api, token }: Props) {
  const back = useSpeciesModeBack();
  const loadMine = useCallback((t: string) => loadOwnership(api, t), [api]);
  const loadTargets = useCallback((t: string) => loadTree(api, t), [api]);
  // Both load side by side: the inner frame then finds the tree in the cache instead of starting after the ownership.
  useRequest({ queryKey: TREE_KEY, token, load: loadTargets, staleTime: SCREEN_STALE_TIME });
  return (
    <FullView title={ui("title")} back={back}>
      <LoadFrame
        queryKey={OWNERSHIP_KEY}
        token={token}
        load={loadMine}
        loadingText={ui("loading")}
        skeletonAtOnce
        loadingFallback={<ProgressSkeleton label={ui("loading")} uncounted={0} />}
      >
        {(ownership: Ownership) => <Content api={api} token={token} ownership={ownership} />}
      </LoadFrame>
    </FullView>
  );
}
