import { DiscoverPageSkeleton } from "@/discover";
import { texts } from "@/shared/lib/text-rules/texts";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton } from "@/shared/ui/skeleton";
import type { DiscoverView } from "../discover-mode";
import table from "../discover-area.de.json";
import { SpeciesPageSkeleton } from "./species-page/species-page.skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/**
 * The body of the destination "Entdecken" while its mode loads (US-QS-14, DS-52): the suggestion card, or the catalog's
 * search with its hits. It carries the one loading status of the mode (DS-56) and shows after the delay (DS-57).
 */
export function DiscoverModeSkeleton({ view }: { view: DiscoverView }) {
  return view === "catalog" ? (
    <SpeciesPageSkeleton label={t("catalog.loading")} />
  ) : (
    <DiscoverPageSkeleton label={t("suggestions.loading")} />
  );
}

/**
 * The body of "Entdecken" below its title (issue 2243): the switch and the mode's body, after the delay (DS-57). The
 * switch block has the height of the loaded switch and the gap under it is that of `SammlungHeader` (issue 2252). The route's
 * fallback and the start frame draw this body; it imports no header and no link, so the start chunk can carry it. The skeleton
 * of the catalog is a file of this folder, not an export of `@/catalog`: a barrel that the start frame reaches puts the lazy
 * pages of its module into the first load (DS-08; the barrel of `@/social` measured about 10 kB, issue 2243).
 */
export function DiscoverBody({ view }: { view: DiscoverView }) {
  return (
    <DelayedSkeleton>
      <Stack dense>
        <Skeleton className="h-[52px] w-full rounded-pill" />
        <DiscoverModeSkeleton view={view} />
      </Stack>
    </DelayedSkeleton>
  );
}
