import type { ReactNode } from "react";
import { Route, useParams } from "react-router";
import { DeckNoteHost } from "@/app/flows";
import type { DeckNoteHost as NoteHost } from "@/shared/patterns/elements/swipe-card/deck-note";
import {
  ExchangePage,
  FriendOfferPage,
  MatchHelpPage,
  MatchPage,
  OfferPage,
  RequestPage,
} from "@/swap";
import { EXCHANGE_PATH, MATCH_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import {
  EXCHANGE_ENTRIES,
  MATCH_ANSWERS_PATH,
  MATCH_CARD_PATTERN,
  MATCH_HELP_PATH,
  exchangeEntryPattern,
  type ExchangeEntry,
} from "@/shared/patterns/navigation/navigation/friends-address";
import { CalmGate } from "../../lazy-areas";

type Token = () => Promise<string | undefined>;

/**
 * The gesture note of the first match deck (US-TAU-02, US-ONB-07): `swap` does not know the onboarding flows, so the app hands it
 * the host. The match deck asks only for its own occasion, `match_gestures`, so a dismissal on "Entdecken" does not hide it.
 */
const matchNoteHost =
  (api: string, token: Token): NoteHost =>
  (children) => (
    <DeckNoteHost api={api} token={token} occasion="match_gestures">
      {children}
    </DeckNoteHost>
  );

/** One offer or request of the exchange has its own address; the id comes from it (US-QS-32, HIG). */
function ExchangeEntryRoute(props: { api: string; token: Token; entry: ExchangeEntry }) {
  const { entryId } = useParams();
  const page = { api: props.api, token: props.token };
  if (props.entry === "offers") return <OfferPage {...page} offerId={entryId ?? ""} />;
  if (props.entry === "friend-offers") return <FriendOfferPage {...page} offerId={entryId ?? ""} />;
  return <RequestPage {...page} swapId={entryId ?? ""} />;
}

/**
 * The routes of the exchange, its entry pages, the match deck, the pages of a match card and of the private lists, and the help
 * of the deck, behind the lock page of "swapping" (US-SOZ-08, US-TAU-01, US-TAU-06, US-QS-32). The deck and the two pages above
 * it render the same element, so the deck stays mounted while they show (`MatchPage`): its position and the 8 s undo of a Yes
 * survive Back (issue 2931).
 */
export function exchangeRoutes(
  api: string,
  token: Token,
  page: (id: string, open: ReactNode) => ReactNode,
) {
  const match = page(
    "swapping",
    <CalmGate page={MatchPage} api={api} token={token} noteHost={matchNoteHost(api, token)} />,
  );
  return [
    <Route
      key="exchange"
      path={EXCHANGE_PATH}
      element={page("swapping", <ExchangePage api={api} token={token} />)}
    />,
    ...EXCHANGE_ENTRIES.map((entry) => (
      <Route
        key={`exchange-${entry}`}
        path={exchangeEntryPattern(entry)}
        element={page("swapping", <ExchangeEntryRoute api={api} token={token} entry={entry} />)}
      />
    )),
    <Route key="match" path={MATCH_PATH} element={match} />,
    <Route key="match-card" path={MATCH_CARD_PATTERN} element={match} />,
    <Route key="match-answers" path={MATCH_ANSWERS_PATH} element={match} />,
    <Route key="match-help" path={MATCH_HELP_PATH} element={page("swapping", <MatchHelpPage />)} />,
  ];
}
