import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { texts } from "@/shared/lib/text-rules/texts";
import { useLockHeader } from "./lock-header";
import table from "./unlock-page.de.json";
import { UnlockSkeleton } from "./unlock-page.skeleton";

const t = texts(table);

/**
 * The lock view at `/unlock/<id>` until its code is there (US-QS-14, US-ONB-05, issue 1697): the header of the function and the
 * shape of its loading state. Whether the function is known shows only once the unlocks are read.
 */
export function UnlockWaiting({ id }: { id: string }) {
  return (
    <FullView fallback {...useLockHeader(id, false)}>
      <DelayedSkeleton delayMs={0}>
        <UnlockSkeleton label={t("loading")} />
      </DelayedSkeleton>
    </FullView>
  );
}
