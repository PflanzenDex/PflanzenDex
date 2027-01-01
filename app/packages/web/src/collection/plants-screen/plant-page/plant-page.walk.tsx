import { useEffect, type ReactNode } from "react";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import type { Walk } from "@/shared/patterns/navigation/walk/use-walk";
import { WalkStep } from "@/shared/patterns/navigation/walk/walk-step/walk-step";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./plant-page.de.json";

const t = texts(table);

/**
 * "Vorherige Pflanze" and "Nächste Pflanze" (US-QS-34) as one item of the bar, together with what stands before them, so
 * the bar keeps its two items (SG-HEAD-05).
 */
function PlantSteps({ walk, before }: { walk: Walk; before?: ReactNode }) {
  return (
    <div className="flex items-center">
      {before}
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
 * The items of the bar of a plant page: the steps of the walk before the page's own last item ("Mehr"), and what stood
 * before that ("Rückgängig") with the steps. Without an order the page keeps its own items.
 */
export function barActions(
  own: PageActions | undefined,
  walk: Walk | undefined,
): PageActions | undefined {
  if (!walk?.listed) return own;
  const last = own?.at(-1);
  const before = own && own.length > 1 ? own[0] : null;
  const steps = <PlantSteps key="walk" walk={walk} before={before} />;
  return last ? [steps, last] : [steps];
}

/** The live region says which plant shows after a step. */
export function useShownInWalk(walk: Walk | undefined, name: string | undefined): void {
  const shown = walk?.shown;
  useEffect(() => {
    if (name !== undefined) shown?.(name);
  }, [shown, name]);
}
