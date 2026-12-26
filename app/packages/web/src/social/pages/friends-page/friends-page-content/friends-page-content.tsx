import { useEffect, useRef } from "react";
import type { FriendRequest } from "@pflanzendex/core";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useKeptFriendCode } from "@/shared/platform/browser/use-kept-friend-code";
import { takeOpenRequest } from "@/shared/platform/browser/friend-link";
import { MarkFailureNotice } from "../../../feed/friends-banner/mark-failure-notice/mark-failure-notice";
import { sharingChoice } from "../../../parts/sharing-panel/sharing-panel";
import { FriendList } from "../../../parts/friend-list/friend-list";
import type { Token } from "../../friends-subpage/friends-subpage";
import { AddFriendLayer } from "../friend-layers/add-friend-layer/add-friend-layer";
import {
  CountedRows,
  ExchangeRows,
  HelpRow,
  SharingRow,
  type ExchangeLock,
} from "../friends-rows/friends-rows";
import type { FriendsPageData } from "../friends-page-data/friends-page-data";
import type { RequestUndo } from "../use-request-undo";
import table from "../../../social.de.json";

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

/** What the page asks for with its data: calm mode shows no counts, a locked exchange has none (US-ACH-08, US-ONB-05). */
export type Options = { calm: boolean; swapLock?: ExchangeLock | undefined };

/**
 * The rows of "Freunde" once its data is in (US-QS-32, F-0247, F-0248). The rows of the exchange and the requests show from
 * the first friend or the first request on (P-09); a result that the undo window still holds keeps them, so a withdrawn
 * request does not vanish without its answer (P-10). One tree for both states, so the empty state keeps its button (and the
 * focus a closing layer returns to) when the first request arrives.
 */
export function FriendsPageContent(props: {
  data: FriendsPageData;
  api: string;
  token: Token;
  onWritten: () => void;
  onFriends: (has: boolean) => void;
  options: Options;
  requestUndo: RequestUndo;
}) {
  const { api, token, data, options, requestUndo } = props;
  const add = useLayer("add");
  useOpenForKeptCode(add);
  const { incoming, outgoing } = data.requests;
  const hasFriends = data.friends.length > 0;
  const started =
    hasFriends || incoming.length > 0 || outgoing.length > 0 || requestUndo.undo.held.length > 0;
  useReportFriends(hasFriends, props.onFriends);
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
    <Stack fill>
      {/* The action "Freund hinzufügen" is the "+" of the bar; without a friend the empty state below carries it, so it shows once (SG-HEAD-05, SG-STATE-01). */}
      {/* The page scrolls as one view: the list of friends is its main part, and the rows before and after it scroll with it (US-QS-32, SG-LIST-01, SG-LIST-02). */}
      <section aria-label={tx("friendsPage.region")} className="min-w-0">
        <PageSections>
          <MarkFailureNotice />
          {started ? (
            <CountedRows
              requests={options.calm ? undefined : incoming.length}
              sent={outgoing.filter((r) => r.status === "requested").length}
              news={data.counts.news}
              requestUndo={requestUndo}
            />
          ) : null}
          <FriendList friends={data.friends} />
          {started ? (
            <ExchangeRows
              offers={data.counts.offers}
              matching={data.counts.matching}
              lock={options.swapLock}
            />
          ) : null}
          <SharingRow
            choice={sharingChoice(data.specimens, data.shared)}
            everythingPrivate={data.everythingPrivate === true}
          />
          {started ? <HelpRow /> : null}
        </PageSections>
      </section>
      <AddFriendLayer api={api} token={token} onWritten={props.onWritten} onSent={onSent} />
    </Stack>
  );
}
