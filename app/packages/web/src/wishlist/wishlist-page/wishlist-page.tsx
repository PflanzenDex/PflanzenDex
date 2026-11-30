import { useCallback, useEffect, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../wishlist.de.json";
import { useInvalidate } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { WriteOutcome, type WishToPlant } from "../actions/actions";
import { loadWishlist, type Wishlist } from "../wishlist-api";
import { Candidates, Controls } from "./parts/candidates/candidates";
import { useWishWrites } from "./parts/use-wish-writes/use-wish-writes";
import { MarkLoaded, useBarActions } from "./parts/bar-actions/bar-actions";
import {
  BOUGHT_LAYER,
  DISCARDED_LAYER,
  HINTS_LAYER,
  WishlistLayers,
} from "./layers/wishlist-layers/wishlist-layers";
import { WishlistPageSkeleton } from "./wishlist-page.skeleton";
import { PageHeader, type PageActions } from "@/shared/patterns/navigation/page-header/page-header";

const t = texts(table);
const KEY = ["wishlist", "candidates"] as const;
type Token = () => Promise<string | undefined>;

/** A layer that covers the screen shows the outcome of the last write itself: the page behind it cannot be seen (P-10). */
function useCoveredByLayer(): boolean {
  const hints = useLayer(HINTS_LAYER).open;
  const bought = useLayer(BOUGHT_LAYER).open;
  const discarded = useLayer(DISCARDED_LAYER).open;
  return hints || bought || discarded;
}

/**
 * The wishlist on one screen (US-QS-22): the outcome of the last write, one line of help, the row of the hints and the
 * ranked wishes as compact rows in pages. The form, the full card, the history and the hints are layers; "Wunsch erfassen"
 * and the history are in the bar (SG-HEAD-05).
 */
function Body(props: {
  data: Wishlist;
  api: string;
  token: Token;
  onWritten: () => void;
  onCreateSpecimen?: (w: WishToPlant) => void;
}) {
  const { data, api, token, onCreateSpecimen } = props;
  const { write, candidate, repair, outcome, send } = useWishWrites(api, token, props.onWritten);
  const covered = useCoveredByLayer();
  const outcomeNode = (
    <WriteOutcome
      done={outcome.done}
      error={outcome.error}
      {...(onCreateSpecimen ? { onCreateSpecimen } : {})}
    />
  );
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      {write.message ? (
        <p role="status" className="rounded-lg border border-border p-2">
          {write.message}
        </p>
      ) : null}
      {covered ? null : outcomeNode}
      <Controls data={data} />
      <Candidates
        list={data.list}
        onBuy={candidate.buy}
        onDiscard={candidate.discard}
        busy={candidate.running}
        access={{ api, token }}
      />
      <WishlistLayers
        data={data}
        access={{ api, token }}
        running={write.running}
        error={write.error}
        onSend={send}
        card={{
          onBuy: candidate.buy,
          onDiscard: candidate.discard,
          onStoreImage: candidate.storeImage,
          busy: candidate.running,
        }}
        repair={repair}
        onReopen={candidate.reopen}
        outcome={covered ? outcomeNode : null}
        {...(onCreateSpecimen ? { onCreateSpecimen } : {})}
      />
    </div>
  );
}

/**
 * Set when a destination shows this page below its own title (US-QS-14). `onActions` takes the two trailing actions of the
 * bar, which then belong to the destination's header (SG-HEAD-05, US-WUN-03).
 */
type Host = {
  onCaption: (text: string | null) => void;
  onActions?: (actions: PageActions | null) => void;
};

/** Tells the host the count line of the loaded list and takes it back when the page goes away (US-QS-14). */
function ReportCaption({ host, open }: { host: Host | undefined; open: number }) {
  useEffect(() => {
    host?.onCaption(open === 1 ? t("page.caption.one") : t("page.caption.other", { count: open }));
    return () => host?.onCaption(null);
  }, [host, open]);
  return null;
}

/**
 * The wishlist (US-WUN-01): the open candidates sorted by the stock of their target light zone, thinnest first, as compact
 * rows in pages with the actions "Gekauft" (US-WUN-03) and "Verwerfen" (US-WUN-05) (US-QS-22). The form, the full card,
 * the bought and discarded wishes (with the way to the plant, US-WUN-05) and the hints are layers. `onCreateSpecimen`
 * starts the creation of a specimen for a bought wish; the app wires it (`wishlist` does not know `collection`).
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
  const [loaded, setLoaded] = useState(false);
  const ownActions = useBarActions(host, loaded);
  const load = useCallback((t: string) => loadWishlist(api, t), [api]);
  return (
    <div
      className={
        host
          ? // Below its title the list takes the free height of the destination, page by page (issue 1154).
            "flex min-h-0 min-w-0 flex-1 flex-col"
          : "rounded-2xl border border-border bg-card px-4 py-6 text-card-foreground md:p-7"
      }
    >
      <section
        aria-labelledby="wishlist-title"
        className={cn("flex min-w-0 flex-col gap-3", host && "min-h-0 flex-1")}
      >
        {host ? (
          <h2 id="wishlist-title" className="sr-only">
            {t("page.title")}
          </h2>
        ) : (
          <PageHeader
            headingId="wishlist-title"
            title={t("page.title")}
            {...(ownActions ? { actions: ownActions } : {})}
          />
        )}
        <LoadFrame
          queryKey={KEY}
          token={token}
          load={load}
          loadingText={t("page.loading")}
          loadingFallback={<WishlistPageSkeleton label={t("page.loading")} />}
        >
          {(data: Wishlist) => (
            <>
              <MarkLoaded onChange={setLoaded} />
              <ReportCaption host={host} open={data.list.candidates.length} />
              <Body
                data={data}
                api={api}
                token={token}
                onWritten={reload}
                {...(onCreateSpecimen ? { onCreateSpecimen } : {})}
              />
            </>
          )}
        </LoadFrame>
      </section>
    </div>
  );
}
