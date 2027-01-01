import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { SkeletonGroup } from "@/shared/ui/skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./archive-page.de.json";

const t = texts(table);

/** The way back of the archive page, as the loaded page has it. */
function useArchiveBack() {
  const { label, onBack } = useParentBack("collection", "plant");
  return { label, onBack };
}

/**
 * The archive while it loads (US-QS-14, DS-52, issue 1697): the header with the way back, then a fixed plausible three rows
 * of the shape of the archived plants. The header is a fallback, so the focus waits for the heading of the loaded page.
 */
export function ArchivePageSkeleton() {
  return (
    <FullView fallback title={t("title")} back={useArchiveBack()}>
      <SkeletonGroup label={t("loading")}>
        <ObjectRowsSkeleton rows={3} />
      </SkeletonGroup>
    </FullView>
  );
}

/** How the load of the archive page shows: its skeleton at once, and its header and way back while it fails too. */
export function useArchiveLoadShape() {
  return {
    skeleton: <ArchivePageSkeleton />,
    skeletonAtOnce: true,
    heading: t("title"),
    back: useArchiveBack(),
  };
}
