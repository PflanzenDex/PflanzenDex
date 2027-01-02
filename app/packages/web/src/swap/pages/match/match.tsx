import { useCallback, useState } from "react";
import { useLocation } from "react-router";
import { EXCHANGE_PATH, MATCH_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import {
  isMatchCardPath,
  MATCH_ANSWERS_PATH,
  matchCardIdOfPath,
} from "@/shared/patterns/navigation/navigation/friends-address";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { BarYield } from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot.yield";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { usePlaceBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { entityKey, type Response, useRepeatKey } from "../../../shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { NO_NOTE, type DeckNoteHost } from "@/shared/patterns/elements/swipe-card/deck-note";
import {
  answerYes,
  loadMatchDeck,
  MATCH_DECK_KEY,
  saveAnswer,
  undoAnswer,
  undoYes,
  type DeckData,
} from "../../api/match-api";
import { MatchCardPage } from "./match-card-page/match-card-page";
import { MatchDeck } from "./match-deck/match-deck";
import { DeckSkeleton } from "./match.skeleton";
import table from "../../swap.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;
const SIGN_IN_NEEDED = {
  ok: false as const,
  error: { code: "access.not_signed_in", text: t("match.signInNeeded") },
};

/** The writes of the deck, each with a fresh token; without a token they answer "sign in" (P-10). */
function useWrites(api: string, token: Token) {
  // One held key per offer and action (US-QS-03): a lost answer on one card never repeats another card's write.
  const keys = useRepeatKey();
  const yes = useCallback(
    async (offerId: string, counter: string | null): ReturnType<typeof answerYes> => {
      const tk = await token();
      return tk
        ? keys.run(
            (key) => answerYes(api, tk, { offerId, counterSpecimenId: counter }, { key }),
            entityKey("offer", offerId, `yes:${counter}`),
          )
        : (SIGN_IN_NEEDED as Response<never>);
    },
    [api, token, keys],
  );
  const answer = useCallback(
    async (offerId: string, a: "no" | "later") => {
      const tk = await token();
      return tk
        ? keys.run(
            (key) => saveAnswer(api, tk, { offerId, answer: a }, { key }),
            entityKey("offer", offerId, `answer:${a}`),
          )
        : (SIGN_IN_NEEDED as Response<never>);
    },
    [api, token, keys],
  );
  const undo = useCallback(
    async (offerId: string) => {
      const tk = await token();
      return tk
        ? keys.run(
            (key) => undoAnswer(api, tk, offerId, { key }),
            entityKey("offer", offerId, "undo"),
          )
        : (SIGN_IN_NEEDED as Response<never>);
    },
    [api, token, keys],
  );
  const undoRequest = useCallback(
    async (offerId: string) => {
      const tk = await token();
      return tk
        ? keys.run(
            (key) => undoYes(api, tk, offerId, { key }),
            entityKey("offer", offerId, "undoYes"),
          )
        : (SIGN_IN_NEEDED as Response<never>);
    },
    [api, token, keys],
  );
  return { yes, answer, undo, undoRequest };
}

type PageProps = {
  api: string;
  token: Token;
  calm?: boolean;
  /** The host of the calm gesture note above the card stack (US-TAU-02, US-ONB-07); the app wires it. Absent: no note. */
  noteHost?: DeckNoteHost;
};

/** The deck as a full view: the header, the host of the note and the deck on its request. */
function DeckView(props: PageProps) {
  const { api, token } = props;
  const withNote = props.noteHost ?? NO_NOTE;
  const load = useCallback((tk: string) => loadMatchDeck(api, tk), [api]);
  const { yes, answer, undo, undoRequest } = useWrites(api, token);
  // The lists "Später ansehen" and "Abgelehnt" are a page of the deck (US-TAU-06): the same view, so the deck stays as it is.
  const onAnswers = useLocation().pathname === MATCH_ANSWERS_PATH;
  const toDeck = usePlaceBack(t("entry.back", { title: t("match.title") }), MATCH_PATH);
  // What the deck puts in the top bar: the undo of the last "Anfragen" for its 8 s (US-TAU-02).
  const [actions, setActions] = useState<PageActions | null>(null);
  return (
    // One screen (US-QS-15, DS-61): the deck fills the frame, so the card takes the free height and the page does not scroll;
    // at a large text size the frame scrolls inside itself (issue 2421).
    <div className="flex min-h-0 min-w-0 flex-col">
      <FullView
        headingId="match-page-title"
        title={onAnswers ? t("match.answers.title") : t("match.title")}
        back={onAnswers ? toDeck : { label: t("match.back"), to: EXCHANGE_PATH }}
        {...(actions ? { actions } : {})}
      >
        {/* The host asks for the note while the deck loads, so the two requests run side by side (US-TAU-02). */}
        {withNote(({ note, decided }) => (
          <LoadFrame
            queryKey={MATCH_DECK_KEY}
            token={token}
            load={load}
            loadingText={t("match.loading")}
            loadingFallback={<DeckSkeleton label={t("match.loading")} />}
            fresh
          >
            {(deck: DeckData) => (
              <MatchDeck
                cards={deck.cards}
                entries={deck.entries}
                empty={deck.empty ?? null}
                requested={deck.requested ?? 0}
                calm={props.calm ?? false}
                note={note}
                onDecided={decided}
                onYes={yes}
                onAnswer={answer}
                onUndo={undo}
                onUndoYes={undoRequest}
                report={setActions}
                answersOpen={onAnswers}
                onDeck={toDeck.onBack}
              />
            )}
          </LoadFrame>
        ))}
      </FullView>
    </div>
  );
}

/**
 * The match deck (US-TAU-01, epic TAU): open offers of friends that match the own wishlist, one card at a time with "Anfragen",
 * "Ablehnen" and "Später" or a swipe; Ablehnen and Später are stored privately (US-TAU-02). A second view on the data of the exchange (US-SOZ-09), no new way to reach strangers.
 * Private by default (P-05); no ranking, no score (FR-TAU-06).
 *
 * "Mehr" of a card opens the details as a page of its own, `/friends/match/card/<offerId>` (`MatchCardPage`, US-QS-32, issue 2931), as
 * the collector card does. Both addresses show this one component, so the deck stays mounted while the page shows: the card the
 * keeper stands on, the answers of this visit and the 8 s of the undo button live in the deck (`useDeck`, its timers) and in a
 * query that is not kept after it closes (`fresh`), so a deck that unmounts under the page would lose all three, and Back would
 * lead to a first card. The deck is hidden (`hidden`, `BarYield`: its header leaves the top bar to the page) and comes back
 * as it was, which is why the match deck keeps no stack outside the view as "Entdecken" does: that one comes back from a
 * stack it kept, this one never leaves. The page comes first in the document, so the first heading of the view is the page's.
 *
 * `/friends/match/answers` is the page of the two private lists (US-TAU-06): the same deck view under its own title, with the
 * way back to the cards, so the stack does not scroll (issue 3316).
 */
export function MatchPage(props: PageProps) {
  const { pathname } = useLocation();
  // An id that cannot be read is an offer that is not there: the page says so (SG-NAV-09).
  const cardId = matchCardIdOfPath(pathname) ?? (isMatchCardPath(pathname) ? "" : null);
  const onCard = cardId !== null;
  return (
    <>
      {cardId !== null && <MatchCardPage api={props.api} token={props.token} offerId={cardId} />}
      <div hidden={onCard} className={onCard ? undefined : "contents"}>
        <BarYield hidden={onCard}>
          <DeckView {...props} />
        </BarYield>
      </div>
    </>
  );
}
