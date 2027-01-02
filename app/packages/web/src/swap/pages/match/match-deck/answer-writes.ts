// The writes of the match deck and the undo window of a Yes (US-TAU-02, US-TAU-03, US-TAU-05): what a write answers is turned
// into one deck action, so `useDeck` only runs it and moves the card (P-10: a refusal stays visible).
import {
  MATCH_ANSWER_LATER,
  MATCH_ANSWER_NO,
  type MatchCard as Card,
  type MatchYesResult,
} from "@pflanzendex/core";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../swap.de.json";
import type { Response } from "../../../../shared/data";
import { cardTitle as title, type DeckAction } from "./deck-state";

const t = texts(table);

export type OnYes = (
  offerId: string,
  counterSpecimenId: string | null,
) => Promise<Response<MatchYesResult>>;
export type OnAnswer = (
  offerId: string,
  answer: "no" | "later",
) => Promise<Response<{ answeredOn: string }>>;
export type OnUndo = (offerId: string) => Promise<Response<unknown>>;

/** The keeper's own offer a card fits both ways with; a Yes proposes it as the counter-offer at once (US-TAU-05). */
export const counterOf = (c: Card): string | null =>
  c.reasons.find((r) => r.kind === "both_ways")?.specimenId ?? null;

/**
 * The code that means the offer cannot be asked for any more: withdrawn, handed over and ended friendship give this one answer,
 * so the keeper is not told which one applies (P-05, owner decision 2026-12-27). The card moves on with the general text.
 */
const GONE = new Set(["offer.not_found"]);

/**
 * Asks for the offer and turns the answer into a deck action; a refusal that is not "gone" keeps the card (P-10). A new
 * request has no notice (the button in the header takes it back), a request that existed already says so (US-TAU-03).
 */
export async function askFor(c: Card, onYes: OnYes, counter: string | null): Promise<DeckAction> {
  const r = await onYes(c.offerId, counter);
  if (r.ok) {
    const notice =
      r.value.outcome === "requested" ? null : t("match.alreadyRequested", { title: title(c) });
    return { type: "yes", offerId: c.offerId, notice };
  }
  if (GONE.has(r.error.code))
    return { type: "gone", notice: `${t("match.entry.state.unavailable")} (${title(c)})` };
  return { type: "refused", error: errorText(r.error.code) };
}

/** Stores "Ablehnen" or "Später" and turns the answer into a deck action; a refusal keeps the card (P-10). */
export function storeAnswer(c: Card, a: "no" | "later", onAnswer: OnAnswer): Promise<DeckAction> {
  return onAnswer(c.offerId, a).then((r) => {
    // Decided by an open request of mine: the card moves on with the reason, nothing is stored (US-TAU-03, P-10).
    if (!r.ok && r.error.code === "swap.already_requested")
      return { type: "gone", notice: t("match.alreadyRequested", { title: title(c) }) };
    if (!r.ok) return { type: "refused", error: errorText(r.error.code) };
    const answeredOn = r.value.answeredOn;
    return a === MATCH_ANSWER_NO
      ? { type: "no", card: c, answeredOn }
      : { type: "later", card: c, answeredOn };
  });
}

/**
 * What a screen reader hears once after an answer (US-TAU-02, SG-FEED-04): the result of a No or a Later, and the notice of a
 * card that went without a request. A new request says its own text with its undo window, everything else says nothing.
 */
export function saidOf(action: DeckAction): string | null {
  if (action.type === MATCH_ANSWER_NO) return t("match.notice.no", { title: title(action.card) });
  if (action.type === MATCH_ANSWER_LATER)
    return t("match.notice.later", { title: title(action.card) });
  if (action.type === "yes" || action.type === "gone") return action.notice;
  return null;
}

/** The one undo window of the deck: a Yes that wrote a request, taken back by the button in the header (US-TAU-02). */
const YES_HOLD = "yes";

/**
 * The refusals of the undo of a Yes that are final (issue 3248): the window of the request is over or the request is gone.
 * Any other failure (offline, server not reachable) can pass on a second try.
 */
const UNDO_CLOSED: ReadonlySet<string> = new Set([
  "swap.undo_window_closed",
  "swap.not_found",
  "offer.not_found",
]);

/**
 * Takes the request of a Yes back: the deck action, and whether the window ends with it. A refusal stays visible (P-10); one
 * that is not final leaves the window open, so the button stays for a second try.
 */
async function withdraw(
  card: Card,
  write: OnUndo,
): Promise<{ action: DeckAction; closed: boolean }> {
  const r = await write(card.offerId);
  if (r.ok) return { action: { type: "undo", card }, closed: true };
  const action: DeckAction = { type: "refused", error: errorText(r.error.code) };
  return { action, closed: UNDO_CLOSED.has(r.error.code) };
}

/**
 * The undo window of a Yes (SG-FEED-03, US-TAU-02): `after(card)` is the step after the answer of the card was written; a new
 * request opens the window for 8 s and announces itself once, with its next step (US-TAU-03); one that existed already has
 * nothing to take back. `card` is the card of the open window (`undefined`: none); `takeBack` is the write of its undo, which
 * ends the window when it succeeded or the refusal is final; a newer Yes replaces the window.
 */
export function useRequestHold() {
  const hold = useUndo<Card>();
  const start = (card: Card) =>
    hold.hold(
      [{ key: YES_HOLD, group: YES_HOLD, item: card, index: 0, undoable: true }],
      t("match.requestedSaid", { title: title(card), name: card.ownerName ?? t("match.someone") }),
    );
  const after = (card: Card) => (action: DeckAction) => {
    if (action.type === "yes" && action.notice === null) start(card);
  };
  const takeBack = (card: Card, write: OnUndo) => async () => {
    const { action, closed } = await withdraw(card, write);
    if (closed) hold.release(YES_HOLD);
    return action;
  };
  return { card: hold.held[0]?.item, after, takeBack };
}

/** The answer of a take-back on the lists page: the deck action when it succeeded, else the reason stays visible (P-10). */
export const settled =
  (done: DeckAction) =>
  (r: Response<unknown>): DeckAction =>
    r.ok ? done : { type: "refused", error: errorText(r.error.code) };
