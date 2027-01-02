import * as React from "react";

/**
 * The question "Eingabe verwerfen?" of a page (US-QS-32, SG-FORM-06): the step that waits for the answer, and the control
 * that had the focus when it was asked. "Verwerfen" takes the step and clears `dirty`; "Weiter bearbeiten" and Escape
 * give the focus back.
 */
export function useQuestion(dirty: React.RefObject<boolean>) {
  const [asking, setAsking] = React.useState(false);
  const step = React.useRef<(() => void) | null>(null);
  const opener = React.useRef<HTMLElement | null>(null);
  const ask = React.useCallback((next: () => void) => {
    if (!step.current) opener.current = document.activeElement as HTMLElement | null;
    step.current = next;
    setAsking(true);
  }, []);
  const keep = React.useCallback(() => {
    step.current = null;
    setAsking(false);
  }, []);
  const discard = () => {
    const next = step.current;
    step.current = null;
    opener.current = null;
    dirty.current = false;
    setAsking(false);
    next?.();
  };
  // "Weiter bearbeiten" and Escape: the focus goes back to where it was, once the dialog is gone (WCAG 2.4.3).
  React.useEffect(() => {
    if (asking || !opener.current) return;
    if (opener.current.isConnected) opener.current.focus();
    opener.current = null;
  }, [asking]);
  return { asking, ask, keep, discard };
}
