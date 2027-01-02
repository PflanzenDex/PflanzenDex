import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useSpeciesModeBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { CollectorCardsSkeleton } from "./collector-cards.skeleton";
import table from "./collector-cards.de.json";

const ui = texts(table);

/**
 * The page "Sammlerkarten" until its code is there (US-QS-14, issue 1697): the header of the page with its way back and the
 * shape of its own loading state. The header is a fallback, so the focus waits for the heading of the loaded page.
 */
export function CollectorCardsWaiting() {
  return (
    <FullView fallback title={ui("title")} back={useSpeciesModeBack()}>
      <CollectorCardsSkeleton label={ui("loading")} />
    </FullView>
  );
}
