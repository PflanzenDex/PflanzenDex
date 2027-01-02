import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import type { Walk } from "@/shared/patterns/navigation/walk/use-walk";
import { walkActions } from "@/shared/patterns/navigation/walk/walk-step/walk-step";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./plant-page.de.json";

const t = texts(table);

/**
 * The items of the bar of a plant page: the steps of the walk before the page's own item ("Mehr"). The steps stand back while
 * "Rückgängig" has their room (`held`), as a title row at 360 px holds no title beside both (SG-HEAD-04).
 */
export function barActions(
  own: PageActions | undefined,
  walk: Walk | undefined,
): PageActions | undefined {
  const labels = { previous: t("walk.previous"), next: t("walk.next") };
  return walkActions(own, walk, labels);
}

/** The marker that a bar with the steps may cut: the page shows it uncut as its first line (SG-TYPE-05). */
export function markerLine(walk: Walk, marker: string | null): string | undefined {
  return walk.listed && marker ? marker : undefined;
}
