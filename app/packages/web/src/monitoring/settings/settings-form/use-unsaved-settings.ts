import { REMINDER_OCCASIONS, type ReminderSettings } from "@pflanzendex/core";
import { useState } from "react";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { Paused } from "../pause-rows/pause-rows";

/** What the fields of "Wann erinnern?" hold. */
type Times = { sendTime: string; quiet: readonly [string, string]; days: string };

/**
 * The times report their unsaved input (US-QS-32): the fields are compared with the values the form opened with, not with a
 * later reload of them.
 */
export function useUnsavedTimes(saved: ReminderSettings, { sendTime, quiet, days }: Times): void {
  const [start] = useState(saved);
  useUnsavedInput(
    sendTime !== start.sendTime ||
      quiet[0] !== (start.quietFrom ?? "") ||
      quiet[1] !== (start.quietTo ?? "") ||
      days !== String(start.measurementDays),
  );
}

/** The pauses report their unsaved input (US-QS-32), compared with the pauses the form opened with. */
export function useUnsavedPauses(saved: Paused, paused: Paused): void {
  const [start] = useState(saved);
  useUnsavedInput(REMINDER_OCCASIONS.some((o) => (paused[o] ?? "") !== (start[o] ?? "")));
}
