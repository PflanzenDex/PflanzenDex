import type { SwapSide } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../swap.de.json";

const t = texts(table);

/** The offer type of a plant: the one type whose specimen goes into the archive on handover (US-SOZ-11, Q-149). */
export const PLANT_TYPE: SwapSide["type"] = "plant";

export const STATUS_TEXT: Record<SwapSide["status"], string> = {
  requested: t("swap.status.requested"),
  accepted: t("swap.status.accepted"),
  handed_over: t("swap.status.handed_over"),
  declined: t("swap.status.declined"),
  canceled: t("swap.status.canceled"),
  withdrawn: t("swap.status.withdrawn"),
};

/** Why the system ended a swap on its own (P-10: nothing disappears without a reason). */
export const CAUSE_TEXT = {
  already_given: t("swap.cause.already_given"),
  friendship_ended: t("swap.cause.friendship_ended"),
  offer_withdrawn: t("swap.cause.offer_withdrawn"),
} as const;

export const swapTitle = (s: SwapSide): string =>
  s.speciesGerman ?? s.speciesLatin ?? t("swap.speciesUnknown");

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
