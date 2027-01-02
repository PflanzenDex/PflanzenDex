import { useCallback, useMemo } from "react";
import { useRequest } from "@/shared/data";
import { DONE_KEY, OPEN_KEY } from "../../shared/api/query-keys";
import { loadDoneTreatments, loadOpenTreatments } from "../../shared/api/treatments-api";

/** What "Grund" and "Mittel" offer: the keeper's own earlier entries, the most recent first (Q-63). */
export type TermSuggestions = { reasons: readonly string[]; agents: readonly string[] };

/** One treatment of the account, as far as its words and its day go. */
type Used = { reason: string; agent: string | null; dueAt: string; doneAt?: string | null };

/** The day an entry stands for: the day it was done, or the day it is planned for. */
const day = (row: Used) => row.doneAt ?? row.dueAt;

/** Trimmed, each once whatever its case, in the order given: the first spelling met stays. */
function distinct(values: readonly (string | null)[]): string[] {
  const seen = new Map<string, string>();
  for (const value of values) {
    const text = value?.trim();
    const key = text?.toLocaleLowerCase("de-DE");
    if (text && key && !seen.has(key)) seen.set(key, text);
  }
  return [...seen.values()];
}

/** Only what the keeper has entered: there is no preset list (P-08). */
export function termSuggestions(rows: readonly Used[]): TermSuggestions {
  const recent = [...rows].sort((a, b) => day(b).localeCompare(day(a)));
  return {
    reasons: distinct(recent.map((r) => r.reason)),
    agents: distinct(recent.map((r) => r.agent)),
  };
}

/**
 * The suggestions of the signed-in keeper, from the open and the done treatments the app reads anyway. A read that is
 * still on its way or has failed adds nothing, and the form never waits for it.
 */
export function useTermSuggestions(
  api: string,
  token: () => Promise<string | undefined>,
  enabled = true,
): TermSuggestions {
  const loadOpen = useCallback((t: string) => loadOpenTreatments(api, t), [api]);
  const loadDone = useCallback((t: string) => loadDoneTreatments(api, t), [api]);
  const open = useRequest({ queryKey: OPEN_KEY, token, load: loadOpen, enabled }).value;
  const done = useRequest({ queryKey: DONE_KEY, token, load: loadDone, enabled }).value;
  return useMemo(() => termSuggestions([...(open ?? []), ...(done ?? [])]), [open, done]);
}
