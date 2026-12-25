import { ChevronDown, ChevronUp } from "lucide-react";
import type { CollectorCard as Card } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./card-step.de.json";

const t = texts(table);

const WAYS = {
  previous: { label: t("previous"), Icon: ChevronUp },
  next: { label: t("next"), Icon: ChevronDown },
} as const;

/**
 * One step to the card before or after, in the bar of the card page (US-QS-32, SG-HEAD-04). The chevrons point up and down,
 * so none looks like the way back. At the first and at the last card the step stays in its place and keeps the focus, shown
 * inactive.
 */
export function CardStep(props: {
  way: keyof typeof WAYS;
  to: Card | undefined;
  onStep: (to: Card) => void;
}) {
  const { label, Icon } = WAYS[props.way];
  const { to } = props;
  return (
    <Button
      type="button"
      variant="plain"
      size="icon"
      aria-label={label}
      blocked={to === undefined}
      onClick={() => {
        if (to) props.onStep(to);
      }}
    >
      <Icon aria-hidden="true" className="size-5 forced-colors:[stroke:ButtonText]" />
    </Button>
  );
}
