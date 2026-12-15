import { CARE_PHASE_DORMANCY, type OfferView } from "@pflanzendex/core";
import { healthText } from "../offer-form/health-text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../swap.de.json";

const t = texts(table);

/**
 * What friends read of an offer (US-SOZ-08, US-SOZ-09): the wish, the note, the health details (open treatment or the last
 * one, never agent or notes) and the dormancy phase. The same lines on the page of my offer and of an offer of a friend.
 */
export function OfferFacts({
  offer,
}: {
  offer: Pick<OfferView, "wish" | "note" | "health" | "phase">;
}) {
  return (
    <>
      {offer.wish && <span className="text-sm">{t("card.wish", { wish: offer.wish })}</span>}
      {offer.note && <span className="text-sm">{t("card.note", { note: offer.note })}</span>}
      <span className="text-sm text-muted-foreground">{healthText(offer.health)}</span>
      {offer.phase === CARE_PHASE_DORMANCY && (
        <span className="text-sm text-muted-foreground">{t("card.dormancy")}</span>
      )}
    </>
  );
}
