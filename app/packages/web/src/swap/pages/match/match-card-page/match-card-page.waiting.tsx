import { CardPageSkeleton } from "@/shared/patterns/display/card/card-page/card-page.skeleton";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { MATCH_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { usePlaceBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../swap.de.json";

const t = texts(table);

/** The way back of a match card: to the deck, named after it (SG-HEAD-04). */
export function useMatchCardBack() {
  return usePlaceBack(t("entry.back", { title: t("match.title") }), MATCH_PATH);
}

/** The page of a match card until its code is there: its header and the shape of the card (US-QS-14, issue 1697). */
export function MatchCardWaiting() {
  return (
    <FullView fallback title={t("entry.offer")} back={useMatchCardBack()}>
      <CardPageSkeleton label={t("match.loading")} picture={false} />
    </FullView>
  );
}
