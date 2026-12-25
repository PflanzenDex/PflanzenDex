import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import type { Banner } from "@pflanzendex/core";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { GroupSections } from "@/shared/lists/grouped-list/grouped-sections/grouped-sections";
import { ROW_GROUP } from "@/shared/lists/grouped-list/row-classes";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { NewPlantsAsOf, NewPlantsCloseNote } from "../friends-banner/friends-banner";
import { MarkFailureNotice } from "../friends-banner/mark-failure-notice/mark-failure-notice";
import { useMarkFailure } from "../friends-banner/mark-failure";
import { useNewPlants, type Token } from "../friends-banner/use-new-plants";
import { useMarkRead, useMarkReadOnClose } from "../friends-banner/use-mark-read";
import { FriendsNewsSkeleton } from "./friends-news.skeleton";
import { groupsOf, NewsRowLink } from "./news-rows/news-rows";
import table from "../../social.de.json";

const t = texts(table);
/** The list of "Heute" that the tile opens: its page is `/today/news`. */
const SECTION = "news";

/** There is something to show: plants that are new, or plants that were read within the window (US-SOZ-06). */
const hasNews = (b: Banner | null): b is Banner => b !== null && (b.count > 0 || b.read.length > 0);

/**
 * The new plants of friends as a tile on "Heute" (US-SOZ-06, US-QS-18, issue 1156): `tile` gets the count of the new plants
 * and the name, the area draws it like its other tiles. The tile stays while plants were read, so "Gelesen" on the page
 * stays reachable (decision P4-C3); then its count is 0. Nothing while there is nothing to show, while it loads or when it
 * fails: the page "Freunde" says it (P-10), and a tile must not appear and vanish again.
 */
export function FriendsNewsTile(props: {
  api: string;
  token: Token;
  tile: (count: number, label: string, section: typeof SECTION) => ReactNode;
}) {
  const { banner } = useNewPlants(props.api, props.token);
  const failed = useMarkFailure() !== null;
  if (!hasNews(banner) && !failed) return null;
  return (
    <>
      {/* A mark that failed after the page was left: its alert stands beside the tile, a row of the grid of its own (SG-FEED-01). */}
      {failed ? (
        <li className="col-span-full">
          <MarkFailureNotice />
        </li>
      ) : null}
      {hasNews(banner) ? props.tile(banner.count, t("news.title"), SECTION) : null}
    </>
  );
}

/** The rows asked for past the loaded ones in one step; the page holds every row of the banner, so it asks for none. */
const PAGE_SIZE = 4;

/**
 * The page behind the tile (`/today/news`, US-QS-18, DS-58): what is new as flat grouped rows, one section per friend, and
 * "Gelesen" with what was read (US-QS-32), with "Stand" above them when the copy is older and the line "Beim Schließen gilt alles
 * als gelesen.". It has no "Als gelesen markieren": leaving the page, by its chevron, by system Back or by a link out of it, marks what
 * it showed as read (US-SOZ-06; the page's unmount is the close). An address with nothing to show (an old link, or seen
 * meanwhile) shows the page with its empty line and the way back, never a silent fallback (F-0103, SG-NAV-09, P-10).
 */
export function FriendsNewsPage(props: { api: string; token: Token }) {
  const { status, offline, banner, reload } = useNewPlants(props.api, props.token);
  const mark = useMarkRead({ api: props.api, token: props.token, reload });
  useMarkReadOnClose(mark, true, banner, offline);
  const navigate = useNavigate();
  if (hasNews(banner))
    return (
      // Every friend is a section of the page's one list, "Gelesen" last (SG-LIST-06, US-QS-32).
      <Stack>
        <MarkFailureNotice />
        {banner.count === 0 ? <p>{t("news.none")}</p> : null}
        <NewPlantsAsOf news={banner} offline={offline} />
        <NewPlantsCloseNote news={banner} offline={offline} />
        <GroupSections
          label={t("feed.list")}
          level={2}
          groups={groupsOf(banner)}
          list={{
            listLabel: t("feed.list"),
            pageSize: PAGE_SIZE,
            // The plant rows never shrink below their content (issue 2293, as the needs of issue 2272): the list gives every
            // row `shrink-0` (issue 2315), so a squeezed list cannot collapse a clipped row to its borders.
            listClassName: ROW_GROUP,
            getKey: (row) => row.key,
            renderItem: (row) => <NewsRowLink row={row} />,
          }}
        />
      </Stack>
    );
  if (status === "pending") return <FriendsNewsSkeleton rows={PAGE_SIZE} />;
  if (status === "error")
    return (
      <EmptyState
        variant="error"
        title={t("news.loadFailed")}
        action={{ label: t("news.retry"), onClick: reload }}
      />
    );
  return (
    <EmptySection
      text={t("news.none")}
      action={{ label: t("news.toToday"), onClick: () => void navigate(PATHS.today) }}
    />
  );
}
