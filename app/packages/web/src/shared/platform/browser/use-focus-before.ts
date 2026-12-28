import * as React from "react";

/**
 * The control that has the focus while the dialog is not up: read in the render that opens it, before the dialog takes the
 * focus (and before a sheet under it has moved it, which Radix would then take for the place to return to).
 */
export function useFocusBefore(open: boolean) {
  const before = React.useRef<HTMLElement | null>(null);
  const was = React.useRef(false);
  if (open && !was.current) before.current = document.activeElement as HTMLElement | null;
  was.current = open;
  return before;
}
