import * as React from "react";
import { mergeRefs } from "@/shared/lib/utils";

/** Vaul's timing of a reset (`resetDrawer` of Vaul 1.1): half a second on the sheet and on its overlay. */
const SNAP_MS = 500;
const SNAP = `${SNAP_MS / 1000}s cubic-bezier(0.32, 0.72, 0, 1)`;

/**
 * Brings the sheet and its overlay back to their place. The sheet slides down with a drag on its handle and only comes
 * back by itself when the drag ends and the sheet stays open; a close that the parent refused (typed input unsaved,
 * US-QS-32) leaves it where the finger put it, so the sheet does it here. The inline transition goes again once it ran,
 * so the sheet's own transition between its heights (`tokens.css`, US-QS-15) applies afterwards.
 */
export function snapBack(sheet: HTMLElement | null, overlay: HTMLElement | null): void {
  if (sheet) {
    sheet.style.transition = `transform ${SNAP}`;
    sheet.style.transform = "translate3d(0, 0, 0)";
    window.setTimeout(() => {
      if (sheet.style.transition.startsWith("transform")) sheet.style.transition = "";
    }, SNAP_MS + 100);
  }
  if (overlay) {
    overlay.style.transition = `opacity ${SNAP}`;
    overlay.style.opacity = "1";
  }
}

/**
 * The overlay comes before the content of its sheet in the page: they share a layer (`z-50`) and the later one lies on top. A
 * sheet that opens again while its old content is still leaving (a form that a layer above it hid for a short time) keeps that
 * content and gets a new overlay after it, which would lie on the form and take every tap (US-QS-32, SG-SHEET-03). The overlay
 * is moved in front of the content when it enters the page; the content stays as it is, so nothing mounts twice and the focus
 * on open and the focus that returns to an opener run once.
 */
function placeBefore(overlay: HTMLElement, content: HTMLElement | null): void {
  if (!content || content.parentNode !== overlay.parentNode) return;
  if (content.compareDocumentPosition(overlay) & Node.DOCUMENT_POSITION_FOLLOWING)
    content.parentNode?.insertBefore(overlay, content);
}

/**
 * Snaps the sheet back at each close the parent refused (US-QS-32); a sheet that mounts after one does not move. Gives the
 * refs of the sheet and of its overlay; `observe` also gets the sheet's element (the height of the sheet reads it).
 */
export function useSnapBack(
  closeRefusals: number,
  ref: React.ForwardedRef<HTMLDivElement>,
  observe: (element: HTMLDivElement | null) => void,
) {
  const sheet = React.useRef<HTMLDivElement | null>(null);
  const overlayElement = React.useRef<HTMLDivElement | null>(null);
  // One callback per forwarded ref: a new one each render would make Vaul detach and attach the sheet on every render.
  const content = React.useMemo(() => mergeRefs(ref, sheet, observe), [ref, observe]);
  const overlay = React.useCallback((element: HTMLDivElement | null) => {
    overlayElement.current = element;
    if (element) placeBefore(element, sheet.current);
  }, []);
  const seen = React.useRef(closeRefusals);
  React.useEffect(() => {
    if (closeRefusals === seen.current) return;
    seen.current = closeRefusals;
    snapBack(sheet.current, overlayElement.current);
  }, [closeRefusals]);
  return { content, overlay };
}
