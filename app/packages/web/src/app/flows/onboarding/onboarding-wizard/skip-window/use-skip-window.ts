import { useCallback, useEffect, useRef, useState } from "react";
import { UNDO_MS } from "@/shared/feedback/undo-row/use-undo";
import { useSay } from "@/shared/platform/announcer/use-say";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./skip-window.de.json";

const ui = texts(table);

/**
 * The skip of the guide with its undo window (US-ONB-01, SG-FEED-03, F-0333): "Überspringen" is one tap and changes Heute at
 * once, but the end of the guide is stored only when the window has run out for `UNDO_MS` or the keeper leaves Heute
 * (`commit`). The skip is held back, not stored and taken back: if the app is closed inside the window, nothing is stored, so
 * the guide is there at the next visit and a skip that was never confirmed never ends it for good (P-10). Saving a plant in
 * the window (`blocked`) ends the window without a skip, because the plant is the end of the guide.
 */
export function useSkipWindow(commit: () => void, blocked: boolean) {
  const [pending, setPending] = useState(false);
  const say = useSay();
  // The window's state and the latest `commit`, read by the timer and by the unmount, which close over nothing else.
  const open = useRef(false);
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  const end = useCallback(() => {
    if (!open.current) return;
    open.current = false;
    latest.current();
  }, []);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => {
      setPending(false);
      end();
    }, UNDO_MS);
    return () => clearTimeout(timer);
  }, [pending, end]);
  // Leaving Heute inside the window: the skip stands (the timer is gone with the page). StrictMode's test unmount finds no window.
  useEffect(() => end, [end]);
  useEffect(() => {
    if (!blocked || !open.current) return;
    open.current = false;
    setPending(false);
  }, [blocked]);
  const start = () => {
    if (blocked || open.current) return;
    open.current = true;
    setPending(true);
    say(ui("skipped"));
  };
  const undo = () => {
    open.current = false;
    setPending(false);
  };
  return { pending, start, undo };
}
