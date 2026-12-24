import type { ReactNode } from "react";
import { Button, type ButtonProps } from "@/shared/ui/button";
import { NetworkSlot } from "@/shared/ui/button.network-gate";

/** One button of the decision row. */
export interface Decide {
  /** The visible text; it stays on one line. */
  label: string;
  /** The accessible name where the label alone says too little (the match deck names the plant and the friend). */
  name?: string | undefined;
  onClick: () => void;
  /** The press writes at once: the button is inactive while the device is offline (US-QS-30). */
  needsNetwork?: boolean | undefined;
}

/** One button of the row: 44 px high (SG-BTN-07), its label on one line. */
function DecisionButton(props: {
  decide: Decide;
  variant?: ButtonProps["variant"];
  className?: string;
  disabled: boolean;
}) {
  const { label, name, onClick, needsNetwork } = props.decide;
  return (
    <Button
      {...(props.variant ? { variant: props.variant } : {})}
      className={props.className}
      disabled={props.disabled}
      needsNetwork={needsNetwork}
      {...(name === undefined ? {} : { "aria-label": name })}
      onClick={onClick}
    >
      {label}
    </Button>
  );
}

/**
 * The decision row of a swipe deck (US-QS-15, US-ENT-01, US-ENT-04, US-TAU-02, SG-BTN-08, owner decision 2026-12-22): the
 * filled Yes first, at full width on its own row, and below it No and Later side by side, in this order; the DOM and so
 * the tab order is the visual one. Each button is 44 px high (SG-BTN-07), no label wraps, and two labels that do not fit
 * side by side stack. The row is 113 px high in both decks and in every state: 1 px of edge, 8 px of padding, two rows of
 * 44 px and 8 px between them.
 *
 * In a tall window the row is pinned above the tab bar while the card scrolls under it (owner decision 2026-12-04,
 * 17-discover, SG-LIST-02): it sticks on the bar's real height, and its own bottom padding carries the focus ring room, so
 * no card shows in the gap between the row and the bar (issue 2777).
 *
 * `notice` is an error banner: it stands above the row, inside the pinned element, over the card, so it is read at once and
 * never covered, and it does not change the row's height (P-10, US-TAU-02, issue 3002).
 *
 * A card that decides nothing, the summary card of "Entdecken" (US-ENT-12), has one button: `no` and `later` are left out
 * and the row keeps its height.
 */
export function DecisionRow(props: {
  yes: Decide;
  no?: Decide | undefined;
  later?: Decide | undefined;
  /** The deck is writing: every button is inactive. */
  disabled?: boolean | undefined;
  notice?: ReactNode;
}) {
  const disabled = props.disabled === true;
  return (
    <div
      data-decision-row=""
      className="relative z-10 shrink-0 border-t border-border bg-background py-2 tall-window:sticky tall-window:bottom-[var(--bar-height,0px)]"
    >
      {props.notice ? (
        <div className="absolute inset-x-0 bottom-full mx-auto mb-2 max-w-md">{props.notice}</div>
      ) : null}
      <div className="mx-auto flex w-full max-w-md flex-col gap-2">
        <NetworkSlot visible={false}>
          <DecisionButton decide={props.yes} disabled={disabled} className="whitespace-nowrap" />
          <div className="flex min-h-11 flex-wrap gap-2">
            {props.no && (
              <DecisionButton
                decide={props.no}
                variant="plain"
                className="flex-1 whitespace-nowrap"
                disabled={disabled}
              />
            )}
            {props.later && (
              <DecisionButton
                decide={props.later}
                variant="tinted"
                className="flex-1 whitespace-nowrap"
                disabled={disabled}
              />
            )}
          </div>
        </NetworkSlot>
      </div>
    </div>
  );
}
