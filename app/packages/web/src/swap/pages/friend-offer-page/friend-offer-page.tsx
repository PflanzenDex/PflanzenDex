import { useCallback, useState, type ComponentPropsWithRef, type Ref } from "react";
import type { ExchangeOffer } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { appendKey, useInvalidate, useWriteAction, type SaveTap } from "../../../shared/data";
import {
  friendOffersKey,
  loadFriendOffers,
  NO_FILTERS,
  requestOffer,
  type FriendOffersData,
  type RequestInput,
} from "../../api/exchange-api";
import { offerLines, offerTitle } from "../../parts/friend-offers/friend-offers";
import { RequestForm } from "../../parts/friend-offers/request-form/request-form";
import { useRequestFocus } from "../../parts/friend-offers/request-form/use-request-focus";
import { MODE_TEXT, TYPE_TEXT } from "../../parts/offer-form/health-text";
import { OfferFacts } from "../../parts/offer-facts/offer-facts";
import { WriteNotice } from "../../parts/write-notice/write-notice";
import { EntryPage, listAddress } from "../entry-page/entry-page";
import { ScientificLine } from "@/shared/species-name/species-name";
import table from "../../swap.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** Every list of friends' offers (any filter) is stale once a request went out. */
const ALL_FRIEND_OFFERS = ["swap", "friend-offers"] as const;

/** The state of the offer for the keeper: requested, lacking, on the wishlist; the badge takes the focus after a request. */
function OfferBadges(props: {
  offer: ExchangeOffer;
  requestedBadge: ComponentPropsWithRef<typeof Badge>;
}) {
  const o = props.offer;
  return (
    <ControlRow as="span">
      {o.requested && <Badge {...props.requestedBadge}>{t("friends.requested")}</Badge>}
      {o.lack === true && <Badge variant="default">{t("friends.lack")}</Badge>}
      {o.onWishlist && <Badge variant="outline">{t("friends.onWishlist")}</Badge>}
    </ControlRow>
  );
}

/** "Pflanze anfragen" opens the request in place; a requested offer has neither the button nor the form. */
function RequestArea(props: {
  offer: ExchangeOffer;
  open: boolean;
  choices: readonly { id: string; name: string }[];
  busy: boolean;
  opener: Ref<HTMLButtonElement>;
  onOpen: () => void;
  onSend: (input: RequestInput, tap: SaveTap) => void;
  onCancel: () => void;
}) {
  const { offer: o } = props;
  if (o.requested) return null;
  if (!props.open)
    return (
      <span className="flex">
        <Button
          ref={props.opener}
          type="button"
          variant="tinted"
          size="touch"
          onClick={props.onOpen}
        >
          {t("friends.requestButton")}
        </Button>
      </span>
    );
  return (
    <RequestForm
      mode={o.mode}
      label={t("request.label", { title: offerTitle(o) })}
      submit={t("request.send")}
      choices={props.choices}
      busy={props.busy}
      onSend={props.onSend}
      onCancel={props.onCancel}
    />
  );
}

function FriendOfferBody(props: {
  offer: ExchangeOffer;
  data: FriendOffersData;
  api: string;
  token: Token;
  onWritten: () => void;
}) {
  const { offer: o, api } = props;
  const [open, setOpen] = useState(false);
  // A sent request is told by its new state alone: the form closes, the reload shows "Angefragt" and the focus goes to it
  // (`useRequestFocus`). The sentence of the write is said by no status text and no live region (SG-FEED-01, SG-FEED-02);
  // a refusal stays an alert of the notice. The sentence is kept for the buffer of an offline write (US-QS-10).
  const write = useWriteAction(props.token, props.onWritten, (_sentence, kind) => {
    if (kind !== "error") setOpen(false);
  });
  const { opener, badge, onSend, onCancel } = useRequestFocus(
    {
      open,
      onSend: (input: RequestInput, tap: SaveTap) =>
        void write.run(
          (tk, opts) => requestOffer({ api, token: tk }, o.offerId, input, opts),
          t("friends.sent", { title: offerTitle(o) }),
          // A create (a request is added to the offer): the operation only, the counter-offer is the body (US-QS-03).
          appendKey("offer", o.offerId, "request"),
          tap.onBuffered,
        ),
      onCancel: () => setOpen(false),
    },
    o.requested,
  );
  const who = o.ownerName ?? t("friends.someone");
  return (
    <div className="min-w-0 break-words">
      <Stack dense>
        <WriteNotice error={write.error} />
        <OfferBadges offer={o} requestedBadge={badge} />
        <ScientificLine scientific={o.speciesLatin} german={o.speciesGerman} />
        <span className="text-sm">
          {metaParts(`${who} · ${TYPE_TEXT[o.type]} · ${MODE_TEXT[o.mode]}`)}
        </span>
        <OfferFacts offer={o} />
        <RequestArea
          offer={o}
          open={open}
          choices={props.data.counterChoices}
          busy={write.running}
          opener={opener}
          onOpen={() => setOpen(true)}
          onSend={onSend}
          onCancel={onCancel}
        />
      </Stack>
    </div>
  );
}

/**
 * One offer of a friend as a pushed page below the exchange (`/friends/exchange/friend-offers/<id>`, US-SOZ-09, US-QS-32, issue 2050):
 * species, giver, kind, mode, the reasons it concerns the keeper, the wish, the note and the health details; "Pflanze anfragen"
 * opens the request in place and a requested offer says "Angefragt". The page reads the unfiltered list, so a filter of the
 * list never hides the offer the keeper opened.
 */
export function FriendOfferPage(props: { api: string; token: Token; offerId: string }) {
  const { api, token, offerId } = props;
  const reload = useInvalidate(ALL_FRIEND_OFFERS);
  const load = useCallback((tk: string) => loadFriendOffers(api, tk, NO_FILTERS), [api]);
  return (
    <EntryPage
      queryKey={friendOffersKey(NO_FILTERS)}
      token={token}
      load={load}
      find={(data: FriendOffersData) => data.offers.find((o) => o.offerId === offerId)}
      kind={t("entry.offer")}
      title={(o) => offerLines(o).title}
      back={() => listAddress("friends")}
    >
      {(o, data) => (
        <FriendOfferBody offer={o} data={data} api={api} token={token} onWritten={reload} />
      )}
    </EntryPage>
  );
}
