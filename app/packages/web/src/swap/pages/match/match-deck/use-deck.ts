import {
  MATCH_ANSWER_NO,
  type MatchCard as Card,
  type MatchEntry,
  type MatchYesResult,
} from "@pflanzendex/core";
import { useEffect, useReducer, useRef, useState } from "react";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../swap.de.json";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import type { Response } from "../../../../shared/data";
import { cardTitle, deckReducer, initialDeck, type DeckAction } from "./deck-state";
import type { Answer } from "./match-actions/match-actions";

/** A button answers the way its swipe would fly the card, so a button and a gesture show the same flight (US-TAU-02). */
const FLIGHT: Record<Answer, SwipeDirection> = { no: "left", yes: "right", later: "up" };
/** A flight decides: a vertical drag is Later in either direction (US-TAU-02). */
const ANSWER: Record<SwipeDirection, Answer> = {
  left: "no",
  right: "yes",
  up: "later",
  down: "later",
};

/** The actions that mean the keeper answered the card; "gone", a refusal and the take-backs are not answers (US-TAU-02). */
const ANSWERED: ReadonlySet<DeckAction["type"]> = new Set<DeckAction["type"]>([
  "yes",
  "no",
  "later",
]);

export type OnYes = (
  offerId: string,
  counterSpecimenId: string | null,
) => Promise<Response<MatchYesResult>>;
export type OnAnswer = (
  offerId: string,
  answer: "no" | "later",
) => Promise<Response<{ answeredOn: string }>>;
export type OnUndo = (offerId: string) => Promise<Response<unknown>>;

const title = cardTitle;
const t = texts(table);

/** What a Yes answered: the request exists, or it existed already (US-TAU-03); the offer is gone: the reason stays visible (P-10). */
const YES_NOTICE: Record<MatchYesResult["outcome"], (c: Card) => string> = {
  requested: (c) =>
    `Angefragt: ${title(c)} von ${c.ownerName ?? "einem Freund"}. Unter Anfragen kannst du sie verfolgen.`,
  already_requested: (c) => `Schon angefragt: ${title(c)}.`,
};

/** Codes that mean the offer cannot be asked for any more; the card then moves on with the reason instead of staying (US-TAU-03). */
const GONE = new Set(["offer.not_active", "offer.not_found"]);

/** Asks for the offer and turns the answer into a deck action; a refusal that is not "gone" keeps the card (P-10). */
async function askFor(c: Card, onYes: OnYes, counter: string | null): Promise<DeckAction> {
  const r = await onYes(c.offerId, counter);
  if (r.ok) return { type: "yes", offerId: c.offerId, notice: YES_NOTICE[r.value.outcome](c) };
  if (GONE.has(r.error.code))
    return { type: "gone", notice: `${errorText(r.error.code)} (${title(c)})` };
  return { type: "refused", error: errorText(r.error.code) };
}

/** Stores "Ablehnen" or "Später" and turns the answer into a deck action; a refusal keeps the card (P-10). */
function storeAnswer(c: Card, a: "no" | "later", onAnswer: OnAnswer): Promise<DeckAction> {
  return onAnswer(c.offerId, a).then((r) => {
    // Decided by an open request of mine: the card moves on with the reason, nothing is stored (US-TAU-03, P-10).
    if (!r.ok && r.error.code === "swap.already_requested")
      return { type: "gone", notice: t("match.alreadyRequested", { title: title(c) }) };
    if (!r.ok) return { type: "refused", error: errorText(r.error.code) };
    const answeredOn = r.value.answeredOn;
    return a === MATCH_ANSWER_NO
      ? {
          type: "no",
          card: c,
          answeredOn,
          notice: `Abgelehnt: ${title(c)}. Der Freund erfährt davon nichts.`,
        }
      : {
          type: "later",
          card: c,
          answeredOn,
          notice: `Später: ${title(c)}. Du findest die Karte unter „Später ansehen“.`,
        };
  });
}

/**
 * The writes of the deck (US-TAU-02, US-TAU-03, US-TAU-06): the deck moves on only when the write succeeded, a refusal
 * stays visible (P-10). "Ablehnen" and "Später" are stored privately; `takeBack` removes a stored answer (undo, "Wieder
 * ansehen", "Aus der Liste entfernen").
 */
export function useDeck(props: {
  cards: readonly Card[];
  entries: readonly MatchEntry[];
  /** My open requests on matching offers, counted by the server (US-TAU-02); the session adds its own Yes answers. */
  requested?: number;
  /** A card was answered with Yes, No or Later (US-TAU-02): the calm gesture note counts as dismissed. */
  onDecided?: (() => void) | undefined;
  onYes: OnYes;
  onAnswer: OnAnswer;
  onUndo: OnUndo;
}) {
  const [s, dispatch] = useReducer(deckReducer, undefined, () =>
    initialDeck(props.cards, props.entries, props.requested),
  );
  const [busy, setBusy] = useState(false);
  /** The direction the card flies to while its answer is written; `null` while it rests in its place. */
  const [exit, setExit] = useState<SwipeDirection | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The next card or the end view: its heading gets the focus, never the page body (SC 2.4.3).
    if (s.moved) (heading.current ?? document.getElementById("match-title"))?.focus();
  }, [s.pos, s.round, s.moved]);
  const current = s.round[s.pos];
  const run = (write: () => Promise<DeckAction>) => {
    setBusy(true);
    // The flight ends with the write: a refusal brings the card back with its error, a success moves on (P-10).
    void write().then((action) => {
      setBusy(false);
      dispatch(action);
      setExit(null);
      if (ANSWERED.has(action.type)) props.onDecided?.();
    });
  };
  /** Sends the request, with an own offer as the counter-offer when the keeper chose one (US-TAU-05). */
  const ask = (counter: string | null) => {
    if (current && !busy) run(() => askFor(current, props.onYes, counter));
  };
  /** A button answers the card: it flies the way its swipe would; "Yes" on a card that fits both ways asks first (US-TAU-05). */
  const answer = (a: Answer) => {
    if (!current || busy || exit !== null) return;
    if (a === "yes" && current.reasons.some((r) => r.kind === "both_ways"))
      return dispatch({ type: "confirm", on: true });
    setExit(FLIGHT[a]);
  };
  /** A drag ended past the threshold: a drag to the right only asks, nothing is sent by a gesture (FR-TAU-03); the others fly. */
  const swipe = (d: SwipeDirection) => {
    if (!current || busy || exit !== null) return;
    if (d === "right") return dispatch({ type: "confirm", on: true });
    setExit(d);
  };
  /** The card has left the screen: the answer of its direction is written now. */
  const finish = (d: SwipeDirection) => {
    if (!current || busy) return;
    const a = ANSWER[d];
    if (a === "yes") ask(null);
    else run(() => storeAnswer(current, a, props.onAnswer));
  };
  const takeBack = (offerId: string, done: DeckAction) => {
    if (busy) return;
    run(() =>
      props
        .onUndo(offerId)
        .then((r) => (r.ok ? done : { type: "refused", error: errorText(r.error.code) })),
    );
  };
  const last = s.round[s.pos - 1];
  const undo = () => last && takeBack(last.offerId, { type: "undo" });
  return { s, dispatch, busy, current, heading, answer, swipe, finish, exit, ask, undo, takeBack };
}
