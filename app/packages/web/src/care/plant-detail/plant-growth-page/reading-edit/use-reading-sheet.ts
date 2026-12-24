import { useCallback, useRef, useState } from "react";
import type { MeasurementRow } from "@pflanzendex/core";

/**
 * Which reading the one sheet of the page shows (US-WAC-08). A row and a point of the chart open the same sheet, so the state sits
 * on the page. The sheet keeps its reading while it slides out (`open` false), and `exited` takes it away. `returnTo` is the
 * control that opened the sheet: the focus goes back to it on close (US-QS-08). When the reading is deleted from the sheet, its
 * undo row takes the place over (`adopt`), because the row and the point it came from are gone.
 */
export function useReadingSheet() {
  const [shown, setShown] = useState<{ row: MeasurementRow; open: boolean } | null>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const openId = useRef<string | null>(null);
  const open = useCallback((row: MeasurementRow, opener: HTMLElement) => {
    returnTo.current = opener;
    openId.current = row.id;
    setShown({ row, open: true });
  }, []);
  const close = useCallback(() => setShown((s) => (s ? { ...s, open: false } : s)), []);
  const exited = useCallback(() => {
    openId.current = null;
    setShown((s) => (s && !s.open ? null : s));
  }, []);
  const adopt = useCallback((id: string, control: HTMLElement) => {
    if (openId.current === id) returnTo.current = control;
  }, []);
  return { shown, returnTo, open, close, exited, adopt };
}
