import type { OfferMode, OfferPreview, OfferType } from "@pflanzendex/core";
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
  give_away: t("mode.give_away"),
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
