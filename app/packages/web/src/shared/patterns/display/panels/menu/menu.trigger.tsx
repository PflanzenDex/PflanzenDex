import { EllipsisVertical } from "lucide-react";
import type * as React from "react";
import { Button } from "@/shared/ui/button";

/** The button that opens a `Menu`: the icon of overflow actions, or a visible word (SG-HEAD-05, "Ansicht"). */
export function MenuTrigger(props: {
  triggerRef: React.Ref<HTMLButtonElement>;
  label: string;
  /** A visible word: it is the name of the button, so there is no `aria-label` that could differ from it (WCAG 2.5.3). */
  text: string | undefined;
  open: boolean;
  controls: string | undefined;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const shared = {
    ref: props.triggerRef,
    type: "button" as const,
    "aria-haspopup": "menu" as const,
    "aria-expanded": props.open,
    "aria-controls": props.controls,
    onClick: props.onToggle,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key !== "ArrowDown") return;
      event.preventDefault();
      props.onOpen();
    },
  };
  if (props.text !== undefined) {
    return (
      <Button {...shared} variant="tinted">
        {props.text}
      </Button>
    );
  }
  return (
    <Button {...shared} variant="ghost" size="icon" aria-label={props.label}>
      <EllipsisVertical aria-hidden="true" className="size-5" />
    </Button>
  );
}
