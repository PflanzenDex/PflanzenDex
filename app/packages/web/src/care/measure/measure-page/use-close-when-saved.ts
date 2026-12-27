import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router";
import { muteTitleFrom } from "@/shared/platform/routing/route-focus/quiet-steps";

/**
 * Closes the view once its save is complete (SG-FORM-06, SG-SHEET-01, issue 2838): the measurement is stored, with its
 * photo, or it waits on the device (US-QS-30). The page below is where the saved value shows (SG-FEED-01). Its title is not
 * said over the words of the save (SG-FEED-04). A refused save and a refused photo are never complete: the view stays.
 */
export function useCloseWhenSaved(complete: boolean, onDone: () => void): void {
  const { key } = useLocation();
  const latest = useRef({ key, onDone });
  useLayoutEffect(() => {
    latest.current = { key, onDone };
  });
  useEffect(() => {
    if (!complete) return;
    muteTitleFrom(latest.current.key);
    latest.current.onDone();
  }, [complete]);
}
