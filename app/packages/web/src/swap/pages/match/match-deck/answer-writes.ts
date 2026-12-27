// The writes of the match deck and the undo window of a Yes (US-TAU-02, US-TAU-03, US-TAU-05): what a write answers is turned
// into one deck action, so `useDeck` only runs it and moves the card (P-10: a refusal stays visible).
import { MATCH_ANSWER_NO, type MatchCard as Card, type MatchYesResult } from "@pflanzendex/core";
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
 * request has no notice (the undo line holds it), a request that existed already says so (US-TAU-03).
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
      ? {
          type: "no",
          card: c,
          answeredOn,
          notice: t("match.notice.no", { title: title(c) }),
        }
      : {
          type: "later",
          card: c,
          answeredOn,
          notice: t("match.notice.later", { title: title(c) }),
        };
  });
}

/** The one undo window of the deck: a Yes that wrote a request, taken back by the line "Angefragt · Rückgängig" (US-TAU-02). */
const YES_HOLD = "yes";

/**
 * The undo window of a Yes (SG-FEED-03, US-TAU-02): `after(card)` is the step after the answer of the card was written; a new
 * request opens the window for 8 s and announces itself once, with its next step (US-TAU-03); one that existed already has no
 * notice to undo. `open` is true while the window lasts. It holds the offer only as a mark: the write stays with the deck.
 * `onOpen` runs when a new request opened the window (the deck puts the focus on the badge of the line, SG-BASE-01).
 */
export function useRequestHold(onOpen?: () => void) {
  const hold = useUndo<string>();
  const start = (card: Card) =>
    hold.hold(
      [{ key: YES_HOLD, group: YES_HOLD, item: card.offerId, index: 0, undoable: true }],
      t("match.result.requested"),
      t("match.requestedSaid", { title: title(card), name: card.ownerName ?? t("match.someone") }),
    );
  const after = (card: Card) => (action: DeckAction) => {
    if (action.type === "yes" && action.notice === null) {
      start(card);
      onOpen?.();
    }
  };
  return { open: hold.held.length > 0, after };
}

/**
 * The refusals of "Rückgängig" that are final (issue 3248): the window of a request is over, the request is gone, or the
 * stored answer is gone. Any other failure (offline, server not reachable) can pass on a second try.
 */
const UNDO_CLOSED: ReadonlySet<string> = new Set([
  "swap.undo_window_closed",
  "swap.not_found",
  "offer.not_found",
]);

/**
 * The answer of a take-back: the deck action when it succeeded, else the reason stays visible (P-10). A "Rückgängig" that
 * failed for a reason that is not final keeps its line.
 */
export const settled =
  (done: DeckAction) =>
  (r: Response<unknown>): DeckAction =>
    r.ok
      ? done
      : {
          type: "refused",
          error: errorText(r.error.code),
          keepsUndo: done.type === "undo" && !UNDO_CLOSED.has(r.error.code),
        };
