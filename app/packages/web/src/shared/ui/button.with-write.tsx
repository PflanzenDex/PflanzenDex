import * as React from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { Button as PlainButton, type ButtonProps } from "./button";
import { useKeptFocus, useTappedWrite } from "./button.writing";
import table from "./button.de.json";

const t = texts(table);

type WriteButtonProps = ButtonProps & {
  /**
   * A write that a press of this control starts is running (US-QS-32, SG-BTN-04): the control pressed shows the look of
   * `pending`; every other control with the same flag stays as it looks and only holds the press. Not with `asChild`.
   */
  writing?: boolean | undefined;
};

/** The press while the shared write runs: no handler and no submit. */
function hold(event: React.MouseEvent<HTMLButtonElement>) {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * The `Button` of a control whose press starts a write that the screen tracks in a flag of its own (`writing`). A screen
 * that has such a control imports `Button` from here instead of `./button`; without `writing` it is the same button. The
 * plain `Button` carries none of this, so the start bundle does not pay for it (DS-08). When the write takes the control
 * away while it holds the focus, the focus goes to what took its place.
 */
const Button = React.forwardRef<HTMLButtonElement, WriteButtonProps>(
  ({ writing, pending, pendingLabel, onClick, ...props }, ref) => {
    const write = useTappedWrite(writing === true);
    const kept = useKeptFocus(ref, writing !== undefined);
    const label = pendingLabel ?? (write.tapped ? t("writing") : undefined);
    return (
      <PlainButton
        ref={kept}
        {...(props as ButtonProps)}
        pending={pending === true || write.tapped}
        {...(label === undefined ? {} : { pendingLabel: label })}
        onClick={writing === true ? hold : writing === undefined ? onClick : write.then(onClick)}
      />
    );
  },
);
Button.displayName = "Button";

export { Button };
