import type { Distribution } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { MANAGE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState, usePlantsBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { useCollection, type Token } from "../../specimens/hooks/use-collection";
import { DistributionView } from "../distribution-view/distribution-view";
import table from "./zones-page.de.json";
import { ZonesSkeleton } from "./zones-page.skeleton";

const t = texts(table);

/** The zones, each with the plants behind it, and the step to the places that hold them (US-QS-19, US-LIC-02). */
function Zones({ distribution }: { distribution: Distribution }) {
  return (
    <PageSections>
      <DistributionView distribution={distribution} />
      <GroupedList>
        <GroupedRow to={MANAGE_ADDRESS} linkState={pushedState()} title={t("manage")} />
      </GroupedList>
    </PageSections>
  );
}

/**
 * The page "Lichtzonen" of the Sammlung (`/collection/zones`, US-QS-19, US-QS-32, SG-NAV-04, issue 1855). It reads the copy of
 * the plants list, so it shows at once when it is opened from there.
 */
export function ZonesPage({ api, token }: { api: string; token: Token }) {
  const back = usePlantsBack();
  const request = useCollection(api, token);
  return (
    <FullView title={t("title")} back={back}>
      <RequestState
        status={request.status}
        {...(request.error ? { errorText: request.error.text } : {})}
        onRetry={request.retry}
        skeleton={<ZonesSkeleton label={t("loading")} />}
        skeletonAtOnce
      >
        {request.value && <Zones distribution={request.value.distribution} />}
      </RequestState>
    </FullView>
  );
}
