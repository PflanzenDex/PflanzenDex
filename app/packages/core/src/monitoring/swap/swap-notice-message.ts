// The text of the swap notice (US-SOZ-12, US-SOZ-10 issue 2999): the requester's display name, the offer kind and the
// species, nothing else (P-05). One request gives its sentence; several due requests give one count (owner decision
// 2026-12-19: no burst of pushes). A changed counter-offer has its own sentence and its own count.
import { productTitle } from "../../kernel";
import type { ReminderMessage } from "../types";
import type { DueSwapNotice, SwapOfferType } from "./swap-notice";
import { SWAP_NOTICE_TEXTS } from "./swap-notice-texts";

/** The offer kinds in the order the count names them. */
const KIND_ORDER: readonly SwapOfferType[] = ["cutting", "plant", "offshoot"];

/** The message of the due requests of one account: a title, the body, and one item per request (P-09). */
export function swapNoticeMessage(due: readonly DueSwapNotice[]): ReminderMessage {
  const [only] = due;
  const body = due.length === 1 && only ? sentenceOf(only) : countOf(due);
  return {
    title: productTitle(),
    body,
    items: due.map((d) => ({
      id: `swap:${d.swapId}`,
      occasion: "swap",
      text: sentenceOf(d),
      nextAction: SWAP_NOTICE_TEXTS.nextAction,
    })),
  };
}

/**
 * "Anna möchte deinen Ableger (Monstera)." for a new request; "Anna hat das Gegenangebot für deinen Ableger (Monstera)
 * geändert." for a change of its counter-offer. The name falls back to "Ein Freund", the species is left out when unknown.
 */
function sentenceOf(d: DueSwapNotice): string {
  const who = d.otherName || SWAP_NOTICE_TEXTS.someone;
  const species = d.speciesGerman || d.speciesLatin;
  const named = species ? ` (${species})` : "";
  const offer = SWAP_NOTICE_TEXTS.offer[d.type];
  if (!d.newRequest && d.changedAt !== null)
    return `${who} ${SWAP_NOTICE_TEXTS.changed} ${offer}${named} ${SWAP_NOTICE_TEXTS.changedDone}.`;
  return `${who} ${SWAP_NOTICE_TEXTS.wants} ${offer}${named}.`;
}

/**
 * The count of several due items: "3 neue Anfragen für deine Stecklinge, Pflanzen und Ableger." for new requests only;
 * "2 geänderte Gegenangebote für deine Pflanzen und Ableger." for changes only; "2 Anfragen an dich sind neu oder geändert." when
 * both are due. Each kind present is named once.
 */
function countOf(due: readonly DueSwapNotice[]): string {
  const news = due.filter((d) => d.newRequest).length;
  if (news > 0 && news < due.length) return `${due.length} ${SWAP_NOTICE_TEXTS.mixedCount}`;
  const kinds = KIND_ORDER.filter((k) => due.some((d) => d.type === k)).map(
    (k) => SWAP_NOTICE_TEXTS.kinds[k],
  );
  const lead = news === 0 ? SWAP_NOTICE_TEXTS.changedCount : SWAP_NOTICE_TEXTS.count;
  return `${due.length} ${lead} ${joinKinds(kinds)}.`;
}

function joinKinds(kinds: readonly string[]): string {
  const last = kinds[kinds.length - 1] ?? "";
  if (kinds.length <= 1) return last;
  return `${kinds.slice(0, -1).join(", ")} ${SWAP_NOTICE_TEXTS.and} ${last}`;
}
