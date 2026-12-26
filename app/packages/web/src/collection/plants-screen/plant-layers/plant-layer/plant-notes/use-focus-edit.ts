import { useEffect, useRef, type MutableRefObject } from "react";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";

/**
 * The first note is written from the empty section, whose button leaves with the empty section once the note is saved. The focus
 * then goes to the bar's "Notiz bearbeiten", the control that now holds the place of the writer (WCAG 2.4.3): after the sheet
 * has closed and the note shows. The caller sets the returned flag when it opens the sheet. A sheet that closes without a note
 * (cancel, Back) clears the flag, so a note that arrives later does not take the focus (a save reads the notes again before it
 * closes the sheet, `useNotes`).
 */
export function useFocusEditAfterFirstNote(
  notes: string | null,
  formOpen: boolean,
  layerId: string,
): MutableRefObject<boolean> {
  const pending = useRef(false);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (formOpen) {
      wasOpen.current = true;
      return;
    }
    if (pending.current && notes !== null) {
      pending.current = false;
      document.getElementById(layerOpenerId(layerId))?.focus();
    } else if (pending.current && wasOpen.current) {
      pending.current = false;
    }
    wasOpen.current = false;
  }, [notes, formOpen, layerId]);
  return pending;
}
