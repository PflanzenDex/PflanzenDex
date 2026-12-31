import { useState } from "react";
import type { VariegationEventRow } from "@pflanzendex/core";
import type { ApiError } from "@/shared/data";
import type { VariegationWrites } from "./use-variegation-writes";

/**
 * The removal of an event behind its question (US-VAR-07, P-10): the event and its photo are gone for good, so the keeper
 * confirms. A refusal stays in the question (SG-STATE-03) and nothing is removed.
 */
export function useEventRemoval(
  writes: VariegationWrites,
  onRemoved: (row: VariegationEventRow) => void,
) {
  const [asked, setAsked] = useState<VariegationEventRow | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const cancel = () => {
    setAsked(null);
    setError(null);
  };
  const confirm = async () => {
    if (!asked) return;
    const r = await writes.remove(asked.id, () => setError(null));
    if (r.error) {
      setError(r.error);
      return;
    }
    cancel();
    onRemoved(asked);
  };
  return {
    asked,
    error,
    ask: (row: VariegationEventRow) => setAsked(row),
    confirm,
    cancel,
  };
}
