import * as React from "react";
import { focusModalTitle } from "@/shared/patterns/responsive/responsive-modal/responsive-modal.focus";
import { holdOpener, keptOpener, restoreFocus } from "./use-layer";
import { layerTakenOver } from "./use-layer.history";
import { LayerHostContext } from "./layer-host/layer-host";

/**
 * Focus on open for a sheet or dialog (US-QS-15, issue 1363): on Back the control the layer was opened from takes the
 * focus when it is in the layer; otherwise the title does (`focusModalTitle`).
 */
export function focusLayerStart(event: Event, returning: boolean, editsStored = false): void {
  const back = returning ? keptOpener(event.currentTarget as HTMLElement | null) : null;
  if (!back) return focusModalTitle(event, editsStored);
  event.preventDefault();
  back.focus();
}

/**
 * The body of a layer stays while a sheet that closes slides out, so it leaves as it came (US-QS-15, F7). A layer that
 * another one replaces has no exit to keep content for: it leaves at once. The sheet and the dialog share this at every
 * width, from 1024 px too (US-QS-32, DS-59): the layer is never a pane, so no width leaves at once on its own.
 */
export function useLeavingBody(open: boolean, replaced: boolean) {
  const [leaving, setLeaving] = React.useState(false);
  const [shownOpen, setShownOpen] = React.useState(open);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (!open && !replaced) setLeaving(true);
  }
  const onExited = React.useCallback(() => setLeaving(false), []);
  return { showBody: open || (leaving && !replaced), onExited };
}

/**
 * Leaves a layer: a form that took it over (the address names the form, or `away` says so) keeps the opener for the close
 * after the form; else the focus goes back to the control that opened the layer. The layer unmounts in the render of the
 * address that names the form, so its last render has not seen it: the address does. A layer that opened above a form
 * has the form in its address all along: leaving it is a close, not a takeover.
 */
function leaveLayer(away: boolean, aboveForm: boolean): void {
  if (!aboveForm && (away || layerTakenOver(window.location.search))) holdOpener();
  else restoreFocus();
}

/**
 * The focus leaves a layer with its address (US-QS-15, issue 1363, issue 1661): a close restores it, and so does an unmount
 * while the layer is open, because a layer mounted only while its address names it has no close of its own. StrictMode
 * unmounts and mounts each effect back to back, so the unmount restore waits a microtask and only a real unmount restores.
 * A layer that a form took over is not closed: it keeps its opener, so the close after the form returns the focus to the
 * control that opened the layer, not to nothing (WCAG 2.4.3).
 */
export function useFocusOnLeave(open: boolean, away = false): void {
  const wasOpen = React.useRef(false);
  const mounted = React.useRef(false);
  const takenOver = React.useRef(away);
  takenOver.current = away;
  // Whether the address named a form when the layer opened: then the layer is above it.
  const aboveForm = React.useRef(false);
  React.useEffect(() => {
    if (open && !wasOpen.current) aboveForm.current = takenOver.current;
    if (wasOpen.current && !open) leaveLayer(takenOver.current, aboveForm.current);
    wasOpen.current = open;
  }, [open]);
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (wasOpen.current) {
        queueMicrotask(() => {
          if (!mounted.current) leaveLayer(takenOver.current, aboveForm.current);
        });
      }
    };
  }, []);
}

/**
 * Reports a layer to its frame while it is mounted, open or not: an address that names a layer nobody mounted gets the notice
 * of the frame (US-QS-32, SG-NAV-09). A layer outside a `LayerHost` still renders, because the sheet and the dialog need no
 * frame; it only has no frame to report to.
 */
export function useLayerFrame(id: string): void {
  const register = React.useContext(LayerHostContext)?.register;
  React.useEffect(() => register?.(id), [register, id]);
}
