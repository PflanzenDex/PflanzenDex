import type { ReviewEntry, ReviewList } from "@pflanzendex/core";
import { useCallback } from "react";
import { useParams } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { usePlaceBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import type { SpeciesParts } from "../../profile-view/species-parts";
import { loadReviewList } from "../review-api";
import { isBatch } from "../review-text";
import { CaseDecide } from "./case-decide/case-decide";
import { CaseHistory } from "./case-history/case-history";
import { DecidedCase } from "./case-decided/case-decided";
import { CaseName, CaseNotes, CaseSections } from "./case-sections/case-sections";
import { CaseTradeNames } from "./case-sections/case-trade-names/case-trade-names";
import { CaseSkeleton } from "./case-skeleton/case-skeleton";
import { TakeBackSection } from "./take-back/take-back";
import { REVIEW_KEY, useCaseActions, type CaseActions } from "./use-case-actions";
import table from "./review-case.de.json";

const t = texts(table);

/** A case that is neither open nor decided for this reviewer: it says so and leads back to the list (P-09, P-10). */
function CaseNotFound() {
  return (
    <EmptyState
      level={2}
      title={t("notFound.title")}
      description={t("notFound.text")}
      action={{ label: t("notFound.action"), to: PATHS.review, replace: true }}
    />
  );
}

/**
 * An open case or an operator batch on one page (US-BES-10): the name, the kind and age, the facts, the texts, the trade
 * names with their sources (US-VAR-01), the earlier versions of a proposal that was proposed again (Q-166), then the
 * decision. A proposal ends in "Entscheiden" with its three buttons; a batch is approved already, so only an operator has a
 * decision left, the take-back.
 */
function OpenCase(props: {
  entry: ReviewEntry;
  operator: boolean;
  actions: CaseActions;
  now: number;
  sourceLink: SpeciesParts["sourceLink"];
}) {
  const { entry, operator, actions, now } = props;
  return (
    <>
      <CaseName name={entry.species?.latinName} />
      <CaseNotes entry={entry} now={now} />
      <CaseSections species={entry.species} />
      <CaseTradeNames entry={entry} link={props.sourceLink} />
      <CaseHistory history={entry.history} />
      {!isBatch(entry) && <CaseDecide entry={entry} actions={actions} />}
      {isBatch(entry) && operator && (
        <TakeBackSection caseId={entry.reviewCase.id} actions={actions} />
      )}
    </>
  );
}

/**
 * The page of one review case at `/review/<id>` (US-BES-10, Q-160, Q-163, Q-165): one scrolling page with "Angaben",
 * "Beschreibung" and "Entscheiden", no sheet and no tabs. The case is read from the review list; a case that is no longer
 * there is looked up among the decided ones. After a decision the page leads back to the list, which says where the case
 * went. The chevron says where it leads: "Zurück zur Prüfliste" (SG-NAV-05).
 */
export function ReviewCasePage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  /** The operator role: only an operator takes an approval back. */
  operator?: boolean;
  now?: () => number;
  /** The link to an outside source, as on the species page (F-0045); without it the source stands as text. */
  sourceLink?: SpeciesParts["sourceLink"];
}) {
  const { api, token } = props;
  const { caseId = "" } = useParams();
  const back = usePlaceBack(t("back"), PATHS.review);
  const actions = useCaseActions(api, token);
  const load = useCallback((tok: string) => loadReviewList(api, tok), [api]);
  const now = (props.now ?? Date.now)();
  const operator = props.operator === true;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <FullView headingId="review-case-title" title={t("title")} back={back}>
        <LoadFrame
          queryKey={REVIEW_KEY}
          token={token}
          load={load}
          loadingText={t("loading")}
          loadingFallback={<CaseSkeleton label={t("loading")} />}
        >
          {(list: ReviewList) => {
            const entry = list.entries.find((e) => e.reviewCase.id === caseId);
            return entry === undefined ? (
              <DecidedCase
                caseId={caseId}
                api={api}
                token={token}
                operator={operator}
                actions={actions}
                missing={<CaseNotFound />}
              />
            ) : (
              <OpenCase
                entry={entry}
                operator={operator}
                actions={actions}
                now={now}
                sourceLink={props.sourceLink}
              />
            );
          }}
        </LoadFrame>
      </FullView>
    </div>
  );
}
