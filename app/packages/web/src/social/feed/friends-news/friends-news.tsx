import { useEffect, useRef, type ReactNode } from "react";
import type { Banner } from "@pflanzendex/core";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { GroupSections } from "@/shared/lists/grouped-list/grouped-sections/grouped-sections";
import { ROW_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { texts } from "@/shared/lib/text-rules/texts";
import { NewPlantsAsOf, NewPlantsCloseNote } from "../friends-banner/friends-banner";
import { useNewPlants, type Token } from "../friends-banner/use-new-plants";
import { useMarkRead, useMarkReadOnClose } from "../friends-banner/use-mark-read";
import { FriendsNewsSkeleton } from "./friends-news.skeleton";
import { groupsOf, NewsRowLink } from "./news-rows/news-rows";
import table from "../../social.de.json";

const t = texts(table);
/** The value of `?sheet=` of the layer on "Heute". */
const LAYER = "news";

/** There is something to show: plants that are new, or plants that were read within the window (US-SOZ-06). */
const hasNews = (b: Banner | null): b is Banner => b !== null && (b.count > 0 || b.read.length > 0);

/**
 * The new plants of friends as a tile on "Heute" (US-SOZ-06, US-QS-18, issue 1156): `tile` gets the count of the new plants
 * and the name, the area draws it like its other tiles. The tile stays while plants were read, so "Gelesen" in the layer
 * stays reachable (decision P4-C3); then its count is 0. Nothing while there is nothing to show, while it loads or when it
 * fails: the page "Freunde" says it (P-10), and a tile must not appear and vanish again.
 */
export function FriendsNewsTile(props: {
  api: string;
  token: Token;
  tile: (count: number, label: string, layer: string) => ReactNode;
}) {
  const { banner } = useNewPlants(props.api, props.token);
  return hasNews(banner) ? <>{props.tile(banner.count, t("news.title"), LAYER)}</> : null;
}

/** The rows asked for past the loaded ones in one step; the layer holds every row of the banner, so it asks for none. */
const PAGE_SIZE = 4;

/**
 * The layer behind the tile (`?sheet=news`): what is new as flat grouped rows, one section per friend, and "Gelesen" with what
 * was read (US-QS-32), with "Stand" above them when the copy is older and the line "Beim Schließen gilt alles als gelesen.". It
 * has no "Als gelesen markieren": closing the layer marks what it showed as read (US-SOZ-06). An address `?sheet=news` with nothing to show (an old link, or seen meanwhile) is
 * closed the same way instead of showing an empty layer (US-QS-18).
 */
export function FriendsNewsLayer(props: { api: string; token: Token }) {
  const { status, offline, banner, reload } = useNewPlants(props.api, props.token);
  const { open, closeLayer } = useLayer(LAYER);
  const stale = open && status === "ready" && !hasNews(banner);
  // Closes once per stale address: Back must not run twice while the address changes.
  const closing = useRef(false);
  useEffect(() => {
    if (!stale) {
      closing.current = false;
      return;
    }
    if (closing.current) return;
    closing.current = true;
    closeLayer();
  }, [stale, closeLayer]);
  const mark = useMarkRead({ api: props.api, token: props.token, reload });
  useMarkReadOnClose(mark, open, banner, offline);
  return (
    <LayerSheet id={LAYER} title={t("news.title")} halfHeight>
      {hasNews(banner) ? (
        // Every friend is a section of the layer's one scrolling list, "Gelesen" last (SG-LIST-06, US-QS-32).
        <div className="flex min-w-0 flex-col gap-3">
          {banner.count === 0 ? <p>{t("news.none")}</p> : null}
          <NewPlantsAsOf news={banner} offline={offline} />
          <NewPlantsCloseNote news={banner} offline={offline} />
          <GroupSections
            label={t("feed.list")}
            jumpLabel={t("news.groups")}
            in="layer"
            level={3}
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
        </div>
      ) : status === "pending" ? (
        <FriendsNewsSkeleton rows={PAGE_SIZE} />
      ) : null}
    </LayerSheet>
  );
}
