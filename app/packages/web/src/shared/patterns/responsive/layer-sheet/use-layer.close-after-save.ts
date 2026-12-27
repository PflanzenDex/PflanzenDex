import { useCallback, useLayoutEffect, useRef } from "react";
import { useLayer } from "./use-layer";

/**
 * Closes the layer `id` after its write was saved (US-QS-32, SG-SHEET-01). The write may answer after the keeper has left the
 * layer, or after another layer has taken its place, and then nothing is closed: a second close would take the keeper one
 * step further back. A caller whose result shows on another page passes `leave`, which takes the place of the close (it
 * navigates away from the layer) and runs under the same condition. The function is stable and reads what is on screen
 * when it runs.
 */
export function useCloseAfterSave(id: string): (leave?: () => void) => void {
  const layer = useLayer(id);
  const now = useRef(layer);
  useLayoutEffect(() => {
    now.current = layer;
    return () => {
      now.current = { ...now.current, open: false };
    };
  });
  return useCallback((leave?: () => void) => {
    if (!now.current.open) return;
    if (leave) leave();
    else now.current.closeLayer();
  }, []);
}
