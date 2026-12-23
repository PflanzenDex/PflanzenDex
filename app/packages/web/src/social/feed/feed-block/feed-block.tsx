import { useCallback, useState } from "react";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { useRequest } from "@/shared/request/use-request";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { texts } from "@/shared/lib/text-rules/texts";
import { loadFeed, type FeedFilter } from "../../api/feed-api";
import { MarkFailureNotice } from "../friends-banner/mark-failure-notice/mark-failure-notice";
import { useMarkRead, useMarkReadOnClose } from "../friends-banner/use-mark-read";
import { useNewPlants, type Token } from "../friends-banner/use-new-plants";
import table from "../../social.de.json";
import { FeedSkeleton } from "./feed-block.skeleton";
import { activeFilters, DEFAULT_DAYS, FilterToggle } from "./feed-block.filters";
import { NewsEmpty, NewsGroups } from "./feed-block.list";
import { newsRows } from "./feed-block.rows";

const t = texts(table);

/**
 * "Neu bei Freunden" (US-SOZ-05, US-SOZ-06, US-QS-32, F-0257, F-0258), the content of the page of that name: what friends newly
 * collected as ONE list, newest first, derived from what they share (nothing private ever shows up, P-05). The plants that
 * are new since the last visit stand in their own section, "Neu seit deinem letzten Besuch", and leaving the page marks
 * them as read (US-SOZ-06; the unmount is the leave, Q-59). There is no banner above the list, no hint and no "Stand": the
 * rows open the friend's collection. Period 14 days by default, filters by friend, period and "only new species"; the filter
 * stays out where the list is empty for lack of friends or shares, and an empty list is one line with one action (Q12,
 * P-09). An unknown date says "Datum unbekannt" (P-08). No ranking and no comparison between friends.
 */
export function FeedBlock(props: {
  api: string;
  token: Token;
  friends: readonly { id: string; name: string | null }[];
}) {
  const { api, token } = props;
  const [filter, setFilter] = useState<FeedFilter>({
    friendId: null,
    days: DEFAULT_DAYS,
    onlyNewSpecies: false,
  });
  const load = useCallback((tk: string) => loadFeed(api, tk, filter), [api, filter]);
  // The last answer stays on screen while another choice loads, so the filters keep their focus (US-QS-07).
  const r = useRequest({
    queryKey: ["social", "feed", filter.friendId, filter.days, filter.onlyNewSpecies],
    token,
    load,
    keepPrevious: true,
  });
  const news = useNewPlants(api, token);
  const mark = useMarkRead({ api, token, reload: news.reload });
  useMarkReadOnClose(mark, true, news.banner, news.offline);
  const feed = r.value;
  const filtered = activeFilters(filter) > 0;
  const listed =
    feed && news.status !== "pending" ? newsRows(feed.events, news.banner, !filtered) : null;
  const kind = feed?.hint.kind;
  const emptyForWant = kind === "no_friends" || kind === "nothing_shared";
  return (
    <section
      aria-label={t("feed.title")}
      aria-busy={r.placeholder || undefined}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <Stack fill>
        <MarkFailureNotice />
        {feed && (filtered || !emptyForWant) ? (
          <FilterToggle friends={props.friends} value={filter} onChange={setFilter} />
        ) : null}
        <RequestState
          status={listed ? "ready" : r.status === "error" ? "error" : "pending"}
          {...(r.error ? { errorText: r.error.text } : {})}
          onRetry={r.retry}
          skeleton={<FeedSkeleton label={t("feed.loading")} />}
        >
          {feed && listed ? (
            listed.fresh.length + listed.seen.length === 0 ? (
              <NewsEmpty hint={feed.hint} />
            ) : (
              <NewsGroups fresh={listed.fresh} seen={listed.seen} known={news.banner !== null} />
            )
          ) : null}
        </RequestState>
      </Stack>
    </section>
  );
}
