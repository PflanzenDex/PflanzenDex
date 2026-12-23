import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { PATHS } from "@/shared/patterns/navigation/navigation/paths";
import { useRequest } from "@/shared/data";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { loadSpecimenCount } from "../../../specimens/cards/cards-api";

/**
 * A page of hints with none to show (US-QS-18, issue 3080): "Nichts fehlt" speaks of plants, so an account without an active
 * plant is returned to "Heute", which names the next step "Pflanze anlegen" (P-09). The plants are counted only then (`ask`).
 * Only a count of this visit decides: `fresh` drops the copy with the page, so a plant saved since never sends the keeper
 * away (issue 1795). A count that failed is unknown and keeps the page (P-08, P-10).
 */
export function NoPlantReturn(props: {
  api: string;
  token: () => Promise<string | undefined>;
  ask: boolean;
  /** The loading state of the page, shown while the plants are counted. */
  loading: ReactNode;
  children: ReactNode;
}) {
  const { api, token, ask } = props;
  const plants = useRequest({
    queryKey: ["collection", "hints", "plants"],
    token,
    load: (t: string) => loadSpecimenCount(api, t),
    enabled: ask,
    fresh: true,
  });
  if (!ask) return props.children;
  if (plants.status === "pending") return <DelayedSkeleton>{props.loading}</DelayedSkeleton>;
  if (plants.value?.active === 0) return <Navigate to={PATHS.today} replace />;
  return props.children;
}
