import { useEffect } from "react";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import type { Walk } from "@/shared/patterns/navigation/walk/use-walk";
import { WalkStep } from "@/shared/patterns/navigation/walk/walk-step/walk-step";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./plant-page.de.json";

const t = texts(table);

/** "Vorherige Pflanze" and "Nächste Pflanze" (US-QS-34) as one item of the bar, so the bar keeps its two (SG-HEAD-05). */
function PlantSteps({ walk }: { walk: Walk }) {
  return (
    <div className="flex items-center">
      <WalkStep
        way="previous"
        label={t("walk.previous")}
        to={walk.previous}
        wanted={walk.wish === "previous"}
        onStep={() => walk.step("previous", true)}
      />
      <WalkStep
        way="next"
        label={t("walk.next")}
        to={walk.next}
        wanted={walk.wish === "next"}
        onStep={() => walk.step("next", true)}
      />
    </div>
  );
}

/**
 * The items of the bar of a plant page: the steps of the walk before the page's own item ("Mehr"). Without an order the page
 * keeps its own items, and so it does while the steps stand back (`held`): "Rückgängig" has their room, as a title row at
 * 360 px holds no title beside both (SG-HEAD-04).
 */
export function barActions(
  own: PageActions | undefined,
  walk: Walk | undefined,
): PageActions | undefined {
  if (!walk?.listed || walk.held) return own;
  const last = own?.at(-1);
  const steps = <PlantSteps key="walk" walk={walk} />;
  return last ? [steps, last] : [steps];
}

/** The marker that a bar with the steps may cut: the page shows it uncut as its first line (SG-TYPE-05). */
export function markerLine(walk: Walk, marker: string | null): string | undefined {
  return walk.listed && marker ? marker : undefined;
}

/** The live region says which plant shows after a step. */
export function useShownInWalk(walk: Walk | undefined, name: string | undefined): void {
  const shown = walk?.shown;
  useEffect(() => {
    if (name !== undefined) shown?.(name);
  }, [shown, name]);
}
