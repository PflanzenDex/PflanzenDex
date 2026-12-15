import type { OfferMode, OfferPreview, OfferType, OfferView } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../swap.de.json";

const t = texts(table);

export const TYPE_TEXT: Record<OfferType, string> = {
  cutting: t("type.cutting"),
  plant: t("type.plant"),
  offshoot: t("type.offshoot"),
};
export const MODE_TEXT: Record<OfferMode, string> = {
  swap: t("mode.swap"),
  give_away: t("mode.giveAway"),
};
/** The state of an offer in words, one text for each state (US-SOZ-08, #2050). */
export const OFFER_STATUS_TEXT: Record<OfferView["status"], string> = {
  open: t("offers.status.open"),
  reserved: t("offers.status.reserved"),
  handed_over: t("offers.status.handedOver"),
  withdrawn: t("offers.status.withdrawn"),
};

/** Health details as the dialog and the list show them: open treatment, or reason and date of the last one (US-SOZ-08). */
export const healthText = (h: OfferPreview["health"]): string =>
  h.treatmentOpen
    ? t("card.treatmentOpen")
    : h.lastTreated
      ? t("health.lastTreated", {
          reason: h.lastTreated.reason,
          date: h.lastTreated.doneAt.split("-").reverse().join("."),
        })
      : t("health.unknown");
