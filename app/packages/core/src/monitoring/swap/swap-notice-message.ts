// The text of the swap notice (US-SOZ-12): the requester's display name, the offer kind and the species, nothing else (P-05).
// One request gives its sentence; several due requests give one count (owner decision 2026-12-19: no burst of pushes).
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

/** "Anna möchte deinen Ableger (Monstera)." The name falls back to "Ein Freund", the species is left out when unknown. */
function sentenceOf(d: DueSwapNotice): string {
  const who = d.otherName || SWAP_NOTICE_TEXTS.someone;
  const species = d.speciesGerman || d.speciesLatin;
  const named = species ? ` (${species})` : "";
  return `${who} ${SWAP_NOTICE_TEXTS.wants} ${SWAP_NOTICE_TEXTS.offer[d.type]}${named}.`;
}

/** "3 neue Anfragen für deine Stecklinge, Pflanzen und Ableger." Each kind present is named once. */
function countOf(due: readonly DueSwapNotice[]): string {
  const kinds = KIND_ORDER.filter((k) => due.some((d) => d.type === k)).map(
    (k) => SWAP_NOTICE_TEXTS.kinds[k],
  );
  return `${due.length} ${SWAP_NOTICE_TEXTS.count} ${joinKinds(kinds)}.`;
}

function joinKinds(kinds: readonly string[]): string {
  const last = kinds[kinds.length - 1] ?? "";
  if (kinds.length <= 1) return last;
  return `${kinds.slice(0, -1).join(", ")} ${SWAP_NOTICE_TEXTS.and} ${last}`;
}
