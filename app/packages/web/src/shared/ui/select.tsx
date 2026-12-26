import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { NetworkReason, useNetworkGate } from "./button.network-gate";
import { fieldClasses, type FieldInvalidProps } from "./input";

type SelectBase = React.SelectHTMLAttributes<HTMLSelectElement> & FieldInvalidProps;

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
  ({ className, invalid, children, ...props }, ref) => (
    <select
      ref={ref}
      aria-invalid={invalid || props["aria-invalid"] || undefined}
      className={cn(fieldClasses, "min-h-[44px] truncate py-2 aria-disabled:opacity-50", className)}
      {...props}
    >
      {children}
    </select>
  ),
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
