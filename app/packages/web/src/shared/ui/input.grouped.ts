import type * as React from "react";
import { editGrouped, groupNumber } from "@/shared/lib/text-rules/typed-number";

type FieldProps = Pick<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "onBlur" | "onPaste" | "onDrop"
>;

/** What a paste or a drop carries, kept for the input event that follows: an input's own event may not tell it. */
const carried = new WeakMap<HTMLInputElement, string>();

/**
 * Whether the edit left nothing of the old text: the field now holds exactly what was inserted. Only then are the points
 * in it the ones it brought ("1.5" pasted over "1.500"). "0" pasted behind "1.500" is an edit like a typed one.
 */
function replacedAll(event: InputEvent, input: HTMLInputElement): boolean {
  const inserted =
    event.data ?? (event.inputType.startsWith("insertFrom") ? carried.get(input) : undefined);
  // A one-line field drops the line breaks of what it takes in.
  return inserted?.replace(/[\r\n]/g, "") === input.value;
}

/**
 * What a `grouped` number field adds to its input (SG-FMT-02): the points appear once the field is left and go once the
 * number is edited, so a half-deleted group ("15.00" of "15.000") never stands there. Focusing changes nothing: the
 * stored value shows grouped, and a selection made by the focus stays. Empty for any other field.
 */
export function groupedHandlers(
  grouped: boolean,
  { value, onChange, onBlur, onPaste, onDrop }: FieldProps,
): FieldProps {
  if (!grouped) return {};
  return {
    onPaste: (event) => {
      carried.set(event.currentTarget, event.clipboardData.getData("text/plain"));
      onPaste?.(event);
    },
    onDrop: (event) => {
      carried.set(event.currentTarget, event.dataTransfer.getData("text/plain"));
      onDrop?.(event);
    },
    onChange: (event) => {
      const input = event.target;
      const native = event.nativeEvent as InputEvent;
      if (typeof value === "string" && native.inputType && !replacedAll(native, input)) {
        const edited = editGrouped(value, input.value);
        if (edited !== input.value) {
          // The points behind the caret were all there before, so the caret keeps its distance to the end without them.
          const behind = input.value.slice(input.selectionEnd ?? input.value.length);
          const caret = edited.length - behind.replaceAll(".", "").length;
          input.value = edited;
          input.setSelectionRange(caret, caret);
        }
      }
      carried.delete(input);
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
