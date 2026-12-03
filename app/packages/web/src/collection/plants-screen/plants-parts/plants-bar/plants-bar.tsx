import { useEffect, useMemo, useRef } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/shared/ui/button";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./plants-bar.de.json";

const t = texts(table);

/** Takes the actions of the plants' bar from a host that shows them in its own bar, and `null` when they go away. */
export type ReportActions = (actions: PageActions | null) => void;

/** The "+" of the bar (SG-HEAD-05): its name says what it creates and it opens the way to a new plant. */
function AddPlantAction({ onAdd }: { onAdd: () => void }) {
  return (
    <Button type="button" size="icon" aria-label={t("add")} onClick={onAdd}>
      <Plus aria-hidden="true" className="size-5" />
    </Button>
  );
}

/**
 * The trailing action of the bar of the plants (SG-HEAD-05, US-QS-32): "+" ("Pflanze anlegen"). A list without a plant
 * shows no "+", because its empty state carries the one action of the view (SG-STATE-01). The Sammlung takes the action
 * through `report` and shows it in its bar, beside "Ansicht"; the screen on its own gets it back and gives it to its own
 * header. The click goes through a ref, so a new handler of the parent does not report the action again.
 */
export function usePlantsBarActions(args: {
  hasPlants: boolean;
  onAdd: () => void;
  report: ReportActions | undefined;
}): PageActions | undefined {
  const { hasPlants, report } = args;
  const latest = useRef(args.onAdd);
  latest.current = args.onAdd;
  const actions = useMemo<PageActions | undefined>(
    () => (hasPlants ? [<AddPlantAction key="add" onAdd={() => latest.current()} />] : undefined),
    [hasPlants],
  );
  useEffect(() => {
    if (!report || !actions) return;
    report(actions);
    return () => report(null);
  }, [report, actions]);
  return report ? undefined : actions;
}
