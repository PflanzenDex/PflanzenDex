import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./pot-label-page.de.json";
import { PotLabelSkeleton } from "./pot-label-page.skeleton";

const t = texts(table);

/** Every state of the page leads back to the plants of the Sammlung (SG-HEAD-04). */
export function usePotLabelBack(): PageBack {
  const { label, onBack } = useParentBack("collection", "plant");
  return { label, onBack };
}

/** The header of the scanned label and the shape of its actions (US-QS-14, DS-52). */
export function PotLabelLoading({ back }: { back: PageBack }) {
  return (
    <Stack>
      <PageHeader fallback title={t("heading")} back={back} />
      <PotLabelSkeleton label={t("loading")} />
    </Stack>
  );
}

/** The page of a scanned label until its code is there: the same header and shape at once (US-QS-14, issue 1697). */
export function PotLabelWaiting() {
  return (
    <LayerHost className="min-h-0">
      <DelayedSkeleton delayMs={0}>
        <PotLabelLoading back={usePotLabelBack()} />
      </DelayedSkeleton>
    </LayerHost>
  );
}
