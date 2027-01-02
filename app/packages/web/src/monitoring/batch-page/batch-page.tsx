// "Mehrere eintragen" (US-BES-20): the keeper chooses plants by location, light zone, due list or by hand and logs
// "Gegossen" or "Gedüngt" for all of them in one step. A plant that could not be logged is named (P-10).
import { useCallback } from "react";
import { Navigate } from "react-router";
import { COLLECTION_KEY, loadAllCards } from "@/collection";
import { useFeature, useRequest } from "@/shared/data";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { ADD_PLANT_ADDRESS, PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./batch-page.de.json";
import { BatchPageSkeleton } from "./batch-page.skeleton";
import { BatchPanel } from "./batch-panel/batch-panel";

type Token = () => Promise<string | undefined>;
const ui = texts(table);

/** Every active plant: a preselection must not miss one that is not loaded yet (P-10). */
const CARDS_KEY = [...COLLECTION_KEY, "batch"] as const;

function BatchView({ api, token }: { api: string; token: Token }) {
  const load = useCallback((t: string) => loadAllCards(api, t), [api]);
  const list = useRequest({ queryKey: CARDS_KEY, token, load });
  const cards = list.value ?? [];
  const status = list.status === "ready" && cards.length === 0 ? "empty" : list.status;
  return (
    <FullView
      headingId="batch-title"
      title={ui("heading")}
      back={{ label: ui("back"), to: PATHS.collection }}
    >
      <RequestState
        status={status}
        {...(list.error ? { errorText: errorText(list.error.code) } : {})}
        onRetry={list.retry}
        skeleton={<BatchPageSkeleton label={ui("loading")} />}
        skeletonAtOnce
        empty={
          <EmptyState
            title={ui("emptyTitle")}
            description={ui("emptyText")}
            action={{ label: ui("addPlant"), href: ADD_PLANT_ADDRESS }}
          />
        }
      >
        <BatchPanel api={api} token={token} cards={cards} />
      </RequestState>
    </FullView>
  );
}

/** The page at its address. The switch "batch_actions" off sends the address to the collection (US-ONB-09, P-12). */
export function BatchPage(props: { api: string; token: Token }) {
  const on = useFeature("batch_actions");
  if (!on) return <Navigate to={PATHS.collection} replace />;
  return <BatchView {...props} />;
}
