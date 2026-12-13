import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FriendRequest } from "@pflanzendex/core";
import { PageHeader, type PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { LayerHost, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useInvalidate } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadFriends, type FriendsData } from "../../api/friends-api";
import { sharingChoice } from "../../parts/sharing-panel/sharing-panel";
import { AddFriendLayer } from "./friend-layers/add-friend-layer/add-friend-layer";
import { AddFriendAction } from "./friend-layers/add-friend-layer/add-friend-layer.action";
import { HelpLayer, ListLayers } from "./friend-layers/friend-layers";
import { ExchangeTiles, HelpOpener, LayerRow, type TileCount } from "./friend-tiles/friend-tiles";
import { CountedRows } from "./counted-rows/counted-rows";
import { useTileCounts, type Options, type Token } from "./tile-counts/use-tile-counts";
import { FriendsPageSkeleton } from "./friends-page-body/friends-page-body";
import { FriendList } from "../../parts/friend-list/friend-list";
import { useRequestUndo, type RequestUndo } from "./use-request-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { keptFriendCode, takeOpenRequest } from "@/shared/platform/browser/friend-link";
import { useKeptFriendCode } from "@/shared/platform/browser/use-kept-friend-code";
import table from "../../social.de.json";

/** The cached read of the friends page; a friend's page that ends a friendship reloads it (US-QS-32). */
export const FRIENDS_KEY = ["social", "friends"] as const;
const tx = texts(table);

/**
 * A code kept from an invitation link opens the layer "Freund hinzufügen" once, at "Code eingeben", with the code filled in
 * (US-SOZ-01 IL-6); the page has its data by then, so a keeper whose email address is unconfirmed or whose feature is off
 * gets the layer after the confirmation or the switch, in the same session (IL-7). Opening redeems nothing. A layer that is
 * open already is not opened again and the request stays: the layer shows the code and settles it itself (`AddFriendBody`),
 * so closing the layer never opens it again.
 */
function useOpenForKeptCode(layer: {
  open: boolean;
  openLayer: (from?: HTMLElement | null) => void;
}) {
  const kept = useKeptFriendCode();
  const latest = useRef(layer);
  latest.current = layer;
  useEffect(() => {
    if (kept !== null && !latest.current.open && takeOpenRequest()) latest.current.openLayer(null);
  }, [kept]);
}

/** Tells the page whether it has a friend, so that its bar shows "+" (SG-HEAD-05); it goes back when the list goes away. */
function useReportFriends(hasFriends: boolean, report: (has: boolean) => void) {
  useEffect(() => {
    report(hasFriends);
    return () => report(false);
  }, [hasFriends, report]);
}

function Body(props: {
  data: FriendsData;
  api: string;
  token: Token;
  onWritten: () => void;
  onFriends: (has: boolean) => void;
  options: Options;
  requestUndo: RequestUndo;
}) {
  const { api, token, data, options, requestUndo } = props;
  const { news, offers, matching } = useTileCounts(api, token, options);
  const add = useLayer("add");
  useOpenForKeptCode(add);
  const requests: TileCount = options.calm ? "hidden" : data.requests.incoming.length;
  const sent = data.requests.outgoing.filter((r) => r.status === "requested").length;
  useReportFriends(data.friends.length > 0, props.onFriends);
  // A send closes the layer and holds its request for the undo window; the layer's announcement is that hold (SR-7, SR-12).
  const onSent = (request: FriendRequest) => {
    add.closeLayer();
    requestUndo.undo.hold(
      [{ key: request.id, group: request.id, item: request, index: 0, undoable: true }],
      tx("outgoing.sent"),
      tx("outgoing.sentSay"),
    );
  };
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      {/* The action "Freund hinzufügen" is the "+" of the bar; without a friend the empty state below carries it, so it shows once (SG-HEAD-05, SG-STATE-01). */}
      {/* The page scrolls as one view: the list of friends is its main part, and the rows before and after it scroll with it (US-QS-32, SG-LIST-01, SG-LIST-02). */}
      <section aria-label={tx("friendsPage.region")} className="flex min-w-0 flex-col gap-4">
        <CountedRows requests={requests} sent={sent} news={news} requestUndo={requestUndo} />
        <FriendList friends={data.friends} />
        <ExchangeTiles counts={{ offers, matching }} swapMark={options.swapMark} />
        <LayerRow
          id="sharing"
          name={tx("layers.sharing")}
          state={sharingChoice(data.specimens, data.shared)}
        />
        <p className="text-sm text-muted-foreground">
          {tx("friendsPage.help")} <HelpOpener />
        </p>
      </section>
      <AddFriendLayer api={api} token={token} onWritten={props.onWritten} onSent={onSent} />
      <ListLayers
        api={api}
        token={token}
        data={data}
        requestUndo={requestUndo}
        onWritten={props.onWritten}
      />
      <HelpLayer />
    </div>
  );
}

/**
 * The page "Freunde" as one screen (US-QS-20, US-SOZ-01, US-SOZ-02, US-QS-15, issue 2419): the one filled action "Freund
 * hinzufügen" as the "+" of the bar (SG-HEAD-05), two counted rows for the requests and the news, the section "Meine
 * Freunde · n" with the friends as one scrolling list (the empty state when there is none), tiles for the exchange and
 * the matching offers, a row for what friends see and one line of help. The requests, the news, the adding, the sharing
 * and the help open as layers (`?sheet=add|requests|news|sharing|help`). Nothing here shows a friend's collection: private
 * by default (P-05), and there are no rankings between friends. A write reloads everything (P-10). Calm mode shows the
 * rows without counts.
 */
export function FriendsPage(props: {
  api: string;
  token: Token;
  calm?: boolean;
  /** The text mark of the locked exchange (US-ONB-05). */
  swapMark?: string;
}) {
  const { api, token } = props;
  const options: Options = { calm: props.calm ?? false, swapMark: props.swapMark };
  const reload = useInvalidate(FRIENDS_KEY);
  const requestUndo = useRequestUndo(api, token, reload);
  // The "+" of the bar needs a friend: without one the empty state carries the action (SG-STATE-01).
  const [hasFriends, setHasFriends] = useState(false);
  const actions = useMemo<PageActions | undefined>(
    () => (hasFriends ? [<AddFriendAction key="add" />] : undefined),
    [hasFriends],
  );
  const load = useCallback(
    async (t: string) => {
      const r = await loadFriends(api, t);
      // A kept code from a link waits for the confirmation of the email address; the page says what comes next (IL-7, P-09).
      return !r.ok && r.error.code === "account.email_unconfirmed" && keptFriendCode() !== null
        ? { ...r, error: { ...r.error, text: tx("link.unconfirmed") } }
        : r;
    },
    [api],
  );
  return (
    <LayerHost className="min-h-0">
      <section
        aria-labelledby="friends-title"
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-3"
      >
        {/* The title is the page's header: in the top bar below md (US-QS-32, SG-HEAD-01). */}
        <PageHeader
          large
          headingId="friends-title"
          title={tx("friendsPage.title")}
          {...(actions ? { actions } : {})}
        />
        <LoadFrame
          queryKey={FRIENDS_KEY}
          token={token}
          load={load}
          loadingText={tx("page.loading")}
          loadingFallback={<FriendsPageSkeleton label={tx("page.loading")} />}
        >
          {(data: FriendsData) => (
            <Body
              data={data}
              api={api}
              token={token}
              onWritten={reload}
              onFriends={setHasFriends}
              options={options}
              requestUndo={requestUndo}
            />
          )}
        </LoadFrame>
      </section>
    </LayerHost>
  );
}
