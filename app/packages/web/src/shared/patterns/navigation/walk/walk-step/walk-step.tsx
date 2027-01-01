import { useEffect, useRef } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/shared/ui/button";

const ICONS = { previous: ChevronUp, next: ChevronDown } as const;

export type WalkWay = keyof typeof ICONS;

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
      <Icon aria-hidden="true" className="size-5 forced-colors:[stroke:ButtonText]" />
    </Button>
  );
}
