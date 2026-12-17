import { useCallback, useState } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../wishlist.de.json";
import { useInvalidate } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import type { WishToPlant } from "../actions/actions";
import { loadWishlist, type Wishlist } from "../wishlist-api";
import { Body } from "./parts/body/body";
import { Frame } from "./parts/frame/frame";
import { ReportCaption, useReportFullView, type Host } from "./parts/host/host";
import { usePushed } from "./parts/pushed/pushed";
import { ReportCounts, useBarActions, type HistoryCounts } from "./parts/bar-actions/bar-actions";
import { WishlistPageSkeleton } from "./wishlist-page.skeleton";

const t = texts(table);
const KEY = ["wishlist", "candidates"] as const;
type Token = () => Promise<string | undefined>;

/**
 * The wishlist (US-WUN-01): the open candidates sorted by the stock of their target light zone, thinnest first, as rows with
 * the reason of their rank; the page of a wish with "Gekauft" (US-WUN-03) and "Wunsch verwerfen" (US-WUN-05); the bought and
 * discarded wishes (with the way to the plant, US-WUN-05) as pages from "Mehr"; the form of a new wish as a sheet (US-QS-32).
 * `onCreateSpecimen` starts the creation of a specimen for a bought wish; the app wires it (`wishlist` does not know
 * `collection`).
 */
export function WishlistPage(props: {
  api: string;
  token: Token;
  onCreateSpecimen?: (w: WishToPlant) => void;
  /** The destination "Sammlung" shows the page below its title: no card frame, no main heading (US-QS-14). */
  host?: Host;
}) {
  const { api, token, onCreateSpecimen, host } = props;
  const reload = useInvalidate(KEY);
  const [counts, setCounts] = useState<HistoryCounts | null>(null);
  const pushed = usePushed();
  useReportFullView(host, pushed !== null);
  const ownActions = useBarActions(host, counts);
  const load = useCallback((tok: string) => loadWishlist(api, tok), [api]);
  const heading = pushed?.sub ? t(`sub.${pushed.sub}`) : t("wish.title");
  return (
    <Frame host={host} page={pushed !== null} actions={ownActions}>
      <LoadFrame
        queryKey={KEY}
        token={token}
        load={load}
        loadingText={t("page.loading")}
        loadingFallback={<WishlistPageSkeleton label={t("page.loading")} page={pushed !== null} />}
        {...(pushed ? { heading } : {})}
        {...(host?.onSettled ? { onSettled: host.onSettled } : {})}
      >
        {(data: Wishlist) => (
          <>
            <ReportCounts
              counts={{
                bought: data.bought.bought.length,
                discarded: data.discarded.discarded.length,
              }}
              onChange={setCounts}
            />
            <ReportCaption host={host} open={data.list.candidates.length} />
            <Body
              data={data}
              api={api}
              token={token}
              pushed={pushed}
              onWritten={reload}
              {...(onCreateSpecimen ? { onCreateSpecimen } : {})}
            />
          </>
        )}
      </LoadFrame>
    </Frame>
  );
}
