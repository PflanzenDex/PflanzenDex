// The text of the swap notice (US-SOZ-12): the requester's display name, the offer kind and the species, nothing else (P-05).
import { productTitle } from "../../kernel";
import type { ReminderMessage } from "../types";
import type { GiverSwapRow } from "./swap-notice";
import { SWAP_NOTICE_TEXTS } from "./swap-notice-texts";

/** What the notice may say: the name, the offer kind and the species of the giver's row. */
export type NoticeSubject = Pick<
  GiverSwapRow,
  "otherName" | "speciesGerman" | "speciesLatin" | "type"
>;

/** The one message of a request: a title, the sentence as body, and the item the Today list shows as well (P-09). */
export function swapNoticeMessage(row: NoticeSubject, swapId: string): ReminderMessage {
  const text = noticeText(row);
  return {
    title: productTitle(),
    body: text,
    items: [
      {
        id: `swap:${swapId}`,
        occasion: "swap",
        text,
        nextAction: SWAP_NOTICE_TEXTS.nextAction,
      },
    ],
  };
}

function noticeText(row: NoticeSubject): string {
  const who = row.otherName || SWAP_NOTICE_TEXTS.someone;
  const species = row.speciesGerman || row.speciesLatin;
  const phrase = species ? ` ${SWAP_NOTICE_TEXTS.speciesLead} ${species}` : "";
  return `${who} möchte ${SWAP_NOTICE_TEXTS.offer[row.type]}${phrase}.`;
}
