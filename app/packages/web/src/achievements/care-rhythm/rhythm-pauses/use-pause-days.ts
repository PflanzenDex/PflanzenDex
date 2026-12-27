import { useState } from "react";
import { localToday } from "@pflanzendex/core";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { currentTimeZone, useBufferedInput } from "../../../shared/data";

const todayHere = () => localToday(new Date(), currentTimeZone());

/**
 * The two days of a new pause (US-ACH-04): both start at today, and the keeper changes them. Changed days that are not
 * entered ask before the sheet closes (US-QS-32, SG-FORM-06); days that wait for the network are entered (US-QS-10).
 * `reset` runs once the pause is entered: the days go back to today, read anew, as midnight may have passed since the
 * sheet opened. A day changed while the pause was sent stays. A pause that waited is delivered then, so the same days
 * entered again are new input.
 */
export function usePauseDays() {
  const [today, setToday] = useState(todayHere);
  const [from, setFrom] = useState(today);
  const [until, setUntil] = useState(today);
  const sent = useBufferedInput(`${from} ${until}`);
  useUnsavedInput((from !== today || until !== today) && !sent.buffered);
  const reset = () => {
    const now = todayHere();
    sent.onBuffered(false);
    setToday(now);
    setFrom((day) => (day === from ? now : day));
    setUntil((day) => (day === until ? now : day));
  };
  return { from, setFrom, until, setUntil, reset, onBuffered: sent.onBuffered };
}
