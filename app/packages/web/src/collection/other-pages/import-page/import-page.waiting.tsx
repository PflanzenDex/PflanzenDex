import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { MoreHelpSkeleton } from "@/shared/patterns/states/more-help-skeleton/more-help-skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./import-page.de.json";

const t = texts(table);

/** The first step of the import: its heading, the file, the template, the help line and the button (DS-52, DS-53). */
function ChooseStepSkeleton() {
  return (
    <SkeletonGroup label={t("loading")} className="min-w-0">
      <Stack>
        <SkeletonLine loadingLine className="w-1/3 text-base font-semibold" />
        <Stack dense>
          <SkeletonLine className="w-24 text-sm leading-none" />
          <Skeleton className="h-11 w-full" />
        </Stack>
        <Skeleton className="h-11 w-48 rounded-pill" />
        <MoreHelpSkeleton />
        <Stack dense>
          <Skeleton className="h-11 w-full rounded-pill sm:w-48" />
          <SkeletonLine className="w-1/2" />
        </Stack>
      </Stack>
    </SkeletonGroup>
  );
}

/** "Pflanzen importieren" until its code is there: its header and the shape of the first step (US-QS-14, issue 1697). */
export function ImportWaiting() {
  return (
    <div className="flex min-h-0 min-w-0 flex-col">
      <FullView fallback title={t("heading")} back={{ label: t("back"), to: PATHS.collection }}>
        <ChooseStepSkeleton />
      </FullView>
    </div>
  );
}
