import { useCallback } from "react";
import { useRequest } from "@/shared/data";
import { loadDeletion } from "../../privacy-api";
import { DELETION_KEY } from "../deletion-key";

type Token = () => Promise<string | undefined>;

/**
 * Whether an account deletion is requested (US-ACC-04, issue 2056): `undefined` while the state loads, `true` while the
 * notice of every page stands, `false` otherwise. A state that cannot be read counts as `false`: the news of the app must not
 * wait on it, and "Daten und Datenschutz" shows that failure as its content (issue 2800). It shares its request with the
 * notice, the page and the row.
 */
export function useDeletionPending(props: { api: string; token: Token }): boolean | undefined {
  const load = useCallback((t: string) => loadDeletion(props.api, t), [props.api]);
  const r = useRequest({ queryKey: DELETION_KEY, fresh: true, token: props.token, load });
  if (r.status === "error") return false;
  return r.value === undefined ? undefined : r.value.requested === true;
}
