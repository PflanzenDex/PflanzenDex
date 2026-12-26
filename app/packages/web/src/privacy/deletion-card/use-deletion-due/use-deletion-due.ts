import { useCallback } from "react";
import { useRequest } from "@/shared/data";
import { loadDeletion } from "../../privacy-api";
import { shortDay } from "../deletion-day";
import { DELETION_KEY } from "../deletion-key";

type Token = () => Promise<string | undefined>;

/**
 * The day of a requested account deletion as "21.11.2026", else `undefined` (US-ACC-04, issue 2056): the meta line of the row
 * "Daten und Datenschutz" in "Konto". It shares its request with the notice and the page, and it stays silent while the state
 * loads or cannot be read: a failed read is shown by the page that shows the state as its content (issue 2800).
 */
export function useDeletionDue(props: { api: string; token: Token }): string | undefined {
  const load = useCallback((t: string) => loadDeletion(props.api, t), [props.api]);
  const r = useRequest({ queryKey: DELETION_KEY, fresh: true, token: props.token, load });
  return r.value?.requested ? shortDay(r.value.dueAt) : undefined;
}
