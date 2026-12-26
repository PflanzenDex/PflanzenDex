import type { SwapSide } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { speciesLinesOr } from "@/shared/species-name/species-name.lines";
import table from "../../swap.de.json";

const t = texts(table);

/** The offer type of a plant: the one type whose specimen goes into the archive on handover (US-SOZ-11, Q-149). */
export const PLANT_TYPE: SwapSide["type"] = "plant";

export const STATUS_TEXT: Record<SwapSide["status"], string> = {
  requested: t("swap.status.requested"),
  accepted: t("swap.status.accepted"),
  handed_over: t("swap.status.handedOver"),
  declined: t("swap.status.declined"),
  canceled: t("swap.status.canceled"),
  withdrawn: t("swap.status.withdrawn"),
};

/** Why the system ended a swap on its own (P-10: nothing disappears without a reason). */
export const CAUSE_TEXT = {
  already_given: t("swap.cause.alreadyGiven"),
  friendship_ended: t("swap.cause.friendshipEnded"),
  offer_withdrawn: t("swap.cause.offerWithdrawn"),
} as const;

/** The species of a swap as a sentence names it: German name, else the scientific name, else "unbekannt" (P-08). */
export const swapTitle = (s: SwapSide): string =>
  s.speciesGerman ?? s.speciesLatin ?? t("swap.speciesUnknown");

/** The title and the meta line of a swap's species, as its row and its page show them (SG-TYPE-08, issue 2175). */
export const swapLines = (s: SwapSide, ...extras: string[]) =>
  speciesLinesOr(t("swap.speciesUnknown"), s.speciesLatin, s.speciesGerman, ...extras);

/** A request that still waits for someone (US-SOZ-10); a finished one belongs to the history (Q-148). */
export const isWaiting = (s: Pick<SwapSide, "status">): boolean =>
  s.status === "requested" || s.status === "accepted";

/**
 * A request that waits for the keeper: the giver's answer to a new request, or the own handover confirmation of an accepted
 * one (Q-148: "Anfragen" lists what waits for the keeper first).
 */
export const waitsForKeeper = (s: SwapSide): boolean =>
  (s.role === "giver" && s.status === "requested") ||
  (s.status === "accepted" && !(s.role === "giver" ? s.confirmedGiver : s.confirmedRecipient));
