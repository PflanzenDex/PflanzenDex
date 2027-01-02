import { useEffect, useRef } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { Button } from "@/shared/ui/button";
import type { Walk } from "../use-walk";
import type { WalkWay } from "../walk-order";

const ICONS = { previous: ChevronUp, next: ChevronDown } as const;

/** The two steps side by side, as one item of a bar. */
function WalkSteps({ walk, labels }: { walk: Walk; labels: Record<WalkWay, string> }) {
  return (
    <div className="flex items-center">
      {(["previous", "next"] as const).map((way) => (
        <WalkStep
          key={way}
          way={way}
          label={labels[way]}
          to={walk[way]}
          wanted={walk.wish === way}
          onStep={() => walk.step(way, true)}
        />
      ))}
    </div>
  );
}

/**
 * The items of the bar of a walked page (US-QS-34): the steps as one item before the page's own last one, so the bar keeps its
 * two (SG-HEAD-05). Without an order the page keeps its own items, and so it does while the steps stand back (`held`).
 */
export function walkActions(
  own: PageActions | undefined,
  walk: Walk | undefined,
  labels: Record<WalkWay, string>,
): PageActions | undefined {
  if (!walk?.listed || walk.held) return own;
  const last = own?.at(-1);
  const steps = <WalkSteps key="walk" walk={walk} labels={labels} />;
  return last ? [steps, last] : [steps];
}

/**
 * One step to the neighbour before or after, in the bar of a page (US-QS-32, US-QS-34, SG-HEAD-04). The chevrons point up
 * and down, so none looks like the way back. At the first and at the last neighbour the step stays in its place and keeps
 * the focus, shown inactive. `wanted`: the keeper stepped with this control and the page was built anew, so it takes the
 * focus again.
 */
export function WalkStep<T>(props: {
  way: WalkWay;
  label: string;
  to: T | undefined;
  onStep: (to: T) => void;
  wanted?: boolean | undefined;
}) {
  const Icon = ICONS[props.way];
  const { to, wanted } = props;
  const control = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (wanted && document.activeElement === document.body)
      control.current?.focus({ preventScroll: true });
  }, [wanted]);
  return (
    <Button
      ref={control}
      type="button"
      variant="plain"
      size="icon"
      aria-label={props.label}
      blocked={to === undefined}
      onClick={() => {
        if (to !== undefined) props.onStep(to);
      }}
    >
      {/* A step at the end keeps the button's own colour, which is GrayText in forced colors (SG-BTN-05). */}
      <Icon
        aria-hidden="true"
        className={cn("size-5", to !== undefined && "forced-colors:[stroke:ButtonText]")}
      />
    </Button>
  );
}
