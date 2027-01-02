import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { NetworkReason, useNetworkGate } from "./button.network-gate";
import { Spinner } from "./button.spinner";
import { useTappedWrite } from "./button.writing";
import { fieldClasses, type FieldInvalidProps } from "./input";

type SelectBase = React.SelectHTMLAttributes<HTMLSelectElement> &
  FieldInvalidProps & {
    /**
     * A write of a select that saves at once runs (US-QS-32, SG-BTN-04): it takes no second choice and keeps the focus, and
     * the one that was changed shows the spinner beside it.
     */
    writing?: boolean | undefined;
    /** Classes of the row that holds the select and the spinner, for a select with `writing` that is not full width. */
    rowClassName?: string | undefined;
  };

/**
 * A select that saves at once (US-QS-30, SG-BTN-05) must be controlled, as a box that does (`Checkbox`): offline it shows the
 * stored value and takes no change.
 */
export type SelectProps =
  (SelectBase & { needsNetwork?: false }) | (SelectBase & { needsNetwork: true; value: string });

/**
 * Styled native `<select>` (ADR 0007: the OS picker is the best mobile experience). Pass `<option>` children; US-QS-07, DS-15,
 * DS-18. A value that does not fit ends with an ellipsis, never cut mid-letter (`truncate`, US-QS-32, issue 1960); the
 * native arrow sits in the field's right padding, so the ellipsis stops before it.
 */
const SelectControl = React.forwardRef<HTMLSelectElement, SelectBase>(
  ({ className, rowClassName, invalid, children, writing, onChange, ...props }, ref) => {
    const write = useTappedWrite(writing === true);
    const change = (event: React.ChangeEvent<HTMLSelectElement>) => {
      // A second choice while the write runs is not taken; React then restores the value of a controlled select.
      if (writing) return;
      write.press();
      onChange?.(event);
    };
    const select = (
      <select
        ref={ref}
        aria-invalid={invalid || props["aria-invalid"] || undefined}
        className={cn(
          fieldClasses,
          "min-h-[44px] truncate py-2 aria-disabled:opacity-50",
          className,
        )}
        {...props}
        {...(write.tapped ? { "aria-disabled": true, "aria-busy": true } : {})}
        onChange={writing === undefined ? onChange : change}
      >
        {children}
      </select>
    );
    // The wrapper stays while nothing runs: a select that moved into it would lose the focus. It is inline-level as the
    // select itself is, so nothing around it moves at rest.
    return writing === undefined ? (
      select
    ) : (
      <span className={cn("inline-flex w-full min-w-0 items-center gap-2", rowClassName)}>
        {select}
        {write.tapped ? <Spinner /> : null}
      </span>
    );
  },
);
SelectControl.displayName = "SelectControl";

/** The keys that leave a select or close a layer around it; every other key would open it or change its value. */
const PASSING_KEYS = new Set(["Tab", "Escape"]);

/** A select that saves at once: the gate is set here, so a plain `Select` subscribes to nothing. */
const NetworkSelect = React.forwardRef<HTMLSelectElement, SelectBase>(
  ({ onChange, onMouseDown, onKeyDown, "aria-describedby": describedBy, ...props }, ref) => {
    const gate = useNetworkGate(describedBy, undefined);
    return (
      <>
        <SelectControl
          ref={ref}
          {...props}
          aria-disabled={gate.offline || props["aria-disabled"] || undefined}
          aria-describedby={gate.describedBy}
          // Offline the picker does not open and no change is taken; React then restores the stored value.
          onMouseDown={gate.offline ? (event) => event.preventDefault() : onMouseDown}
          onKeyDown={
            gate.offline
              ? (event) => {
                  if (!PASSING_KEYS.has(event.key)) event.preventDefault();
                }
              : onKeyDown
          }
          onChange={(event) => {
            if (!gate.offline) onChange?.(event);
          }}
        />
        {/* A block, so the two lines of the reason keep their own line height below the field. */}
        {gate.inline ? <NetworkReason id={gate.reasonId} className="block" /> : null}
      </>
    );
  },
);
NetworkSelect.displayName = "NetworkSelect";

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ needsNetwork, ...props }, ref) =>
    needsNetwork ? <NetworkSelect ref={ref} {...props} /> : <SelectControl ref={ref} {...props} />,
);
Select.displayName = "Select";

export { Select };
