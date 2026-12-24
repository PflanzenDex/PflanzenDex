import type * as React from "react";
import { editGrouped, groupNumber } from "@/shared/lib/text-rules/typed-number";

type FieldProps = Pick<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "onBlur"
>;

/** Text that arrives whole brings its own points ("1.5" pasted over "1.500"): it is taken as it is. */
const WHOLE_TEXT = ["insertFromPaste", "insertFromDrop", "insertReplacementText"];

/**
 * What a `grouped` number field adds to its input (SG-FMT-02): the points appear once the field is left and go once the
 * number is edited, so a half-deleted group ("15.00" of "15.000") never stands there. Focusing changes nothing: the
 * stored value shows grouped, and a selection made by the focus stays. Empty for any other field.
 */
export function groupedHandlers(
  grouped: boolean,
  { value, onChange, onBlur }: FieldProps,
): FieldProps {
  if (!grouped) return {};
  return {
    onChange: (event) => {
      const input = event.target;
      const kind = (event.nativeEvent as Partial<InputEvent>).inputType;
      if (typeof value === "string" && kind && !WHOLE_TEXT.includes(kind)) {
        const edited = editGrouped(value, input.value);
        if (edited !== input.value) {
          // The points behind the caret were all there before, so the caret keeps its distance to the end without them.
          const behind = input.value.slice(input.selectionEnd ?? input.value.length);
          const caret = edited.length - behind.replaceAll(".", "").length;
          input.value = edited;
          input.setSelectionRange(caret, caret);
        }
      }
      onChange?.(event);
    },
    onBlur: (event) => {
      const left = groupNumber(event.target.value);
      if (left !== event.target.value) {
        event.target.value = left;
        onChange?.(event);
      }
      onBlur?.(event);
    },
  };
}
