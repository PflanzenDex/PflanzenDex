import type { ReviewList } from "@pflanzendex/core";
import { useCallback } from "react";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { GROUP } from "@/shared/lists/grouped-list/group-classes";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/shared/patterns/elements/segmented-control/segmented-control";
import { SectionSwipe } from "@/shared/patterns/elements/side-swipe/section-swipe/section-swipe";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState, useAccountBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { useInvalidate } from "../../../shared/data";
import { loadReviewList } from "../review-api";
import { REVIEW_KEY } from "../review-case/use-case-actions";
import { CaseRows, type CaseRowItem } from "../review-row/review-row";
import { flagsOf, isBatch, proposalMeta, summaryText } from "../review-text";
import { DecidedList } from "./decided-list/decided-list";
import { DuplicatesNotice } from "./duplicates-notice/duplicates-notice";
import { ReviewPageSkeleton } from "./review-page.skeleton";
import { TradeNameSection } from "./trade-names/trade-names";
import { useTradeNameQueue, type TradeNameQueue } from "./trade-names/use-trade-names";
import { useNotice, useShow, type Show } from "./use-list-view";
import table from "./review-page.de.json";

const t = texts(table);
const SHOW_OPTIONS: readonly SegmentedOption<Show>[] = [
  { value: "open", label: t("choice.open") },
  { value: "decided", label: t("choice.decided") },
];

/** The open proposals as rows: kind and age, then what needs attention (flags), so a row says what to do first (P-09). */
const openRows = (list: ReviewList, now: number): CaseRowItem[] =>
  list.entries
    .filter((e) => !isBatch(e))
    .map((e) => ({
      id: e.reviewCase.id,
      name: e.species?.latinName,
      meta: [proposalMeta(e, now), ...flagsOf(e)].join(" · "),
    }));

/**
 * The open proposals: the species cases, then the trade names (US-VAR-01). The empty state stands only when neither has one,
 * and not before the trade names are there (P-09, P-10).
 */
function OpenList(props: {
  api: string;
  token: () => Promise<string | undefined>;
  rows: CaseRowItem[];
  queue: TradeNameQueue;
  now: number;
  reload: () => void;
}) {
  const { rows, queue } = props;
  return (
    <>
      {rows.length > 0 && <CaseRows items={rows} label={t("list.open")} resetKey="open" />}
      {rows.length === 0 && queue.ready && queue.entries.length === 0 && (
        <EmptyState
          level={2}
          title={t("empty.open.title")}
          description={t("empty.open.text")}
          action={{ label: t("empty.open.action"), onClick: props.reload }}
        />
      )}
      <TradeNameSection api={props.api} token={props.token} queue={queue} now={props.now} />
    </>
  );
}

/** The list of one choice with the notices of the Prüfliste above it (US-QS-15, US-BES-10). */
function ReviewBody(props: {
  api: string;
  token: () => Promise<string | undefined>;
  list: ReviewList;
  queue: TradeNameQueue;
  show: Show;
  choose: (show: Show) => void;
  now: number;
  reload: () => void;
}) {
  const { list, show, choose, now } = props;
  const rows = show === "open" ? openRows(list, now) : [];
  const summary = show === "open" ? summaryText(list, now) : "";
  return (
    <>
      <SegmentedControl
        label={t("choice.label")}
        options={SHOW_OPTIONS}
        value={show}
        onChange={choose}
      />
      <SectionSwipe>
        {summary && <p className="m-0 text-sm">{summary}</p>}
        <DuplicatesNotice duplicates={list.duplicates} />
        <ul className={GROUP}>
          <GroupedRow
            title={t("mergeEntries")}
            to={`${PATHS.review}/merge-entries`}
            linkState={pushedState()}
          />
        </ul>
        {show === "decided" ? (
          <DecidedList
            api={props.api}
            token={props.token}
            list={list}
            onOpen={() => choose("open")}
          />
        ) : (
          <OpenList {...props} rows={rows} />
        )}
      </SectionSwipe>
    </>
  );
}

/**
 * The Prüfliste for operators and reviewers (US-BES-10): the open proposals first, "Entschieden" behind its choice with every
 * decided case. A row opens the page of its case (`/review/<id>`). After a decision the page of the case leads back here and
 * its words stand above the list (P-10). The chevron leads to Konto, where the Prüfliste is opened from.
 */
export function ReviewPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  now?: () => number;
}) {
  const { api, token } = props;
  const reload = useInvalidate(REVIEW_KEY);
  const [show, choose] = useShow();
  const back = useAccountBack();
  const notice = useNotice();
  const load = useCallback((tok: string) => loadReviewList(api, tok), [api]);
  const queue = useTradeNameQueue(api, token);
  const now = (props.now ?? Date.now)();
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <FullView headingId="review-title" title={t("title")} back={back}>
        {notice && <p className="m-0 rounded-card border border-border p-3 text-sm">{notice}</p>}
        <LoadFrame
          queryKey={REVIEW_KEY}
          token={token}
          load={load}
          loadingText={t("loading")}
          loadingFallback={<ReviewPageSkeleton label={t("loading")} />}
        >
          {(list: ReviewList) => (
            <ReviewBody
              api={api}
              token={token}
              list={list}
              queue={queue}
              show={show}
              choose={choose}
              now={now}
              reload={reload}
            />
          )}
        </LoadFrame>
      </FullView>
    </div>
  );
}
