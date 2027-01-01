import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { usePlantsBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./zones-page.de.json";
import { ZonesSkeleton } from "./zones-page.skeleton";

const t = texts(table);

/** "Lichtzonen" until its code is there: its header and the shape of its own loading state (US-QS-14, issue 1697). */
export function ZonesWaiting() {
  return (
    <FullView fallback title={t("title")} back={usePlantsBack()}>
      <ZonesSkeleton label={t("loading")} />
    </FullView>
  );
}
