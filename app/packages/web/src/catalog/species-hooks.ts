import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import type { SpeciesSearch } from "@pflanzendex/core";
import {
  createKey,
  entityKey,
  SIGN_IN,
  useInvalidate,
  useReload,
  useRequest,
  type ApiError,
  type Request,
  useRepeatKey,
  withConflictDismiss,
} from "../shared/data";
import { REVIEW_KEY } from "./review/review-case/use-case-actions";
import {
  loadSpecies,
  propose,
  reproposeSpecies,
  searchSpeciesPage,
  type SpeciesView,
} from "./species-api";

type Token = () => Promise<string | undefined>;
export const SEARCH_KEY = ["catalog", "search"] as const;

/** A create (a species proposal is added): the operation only, the form is the body (US-QS-03). */
const PROPOSE = createKey("species", "propose");

/** The text after a short pause, so typing does not send a request per letter. */
function useDebounced(text: string, ms: number): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), text ? ms : 0);
    return () => clearTimeout(timer);
  }, [text, ms]);
  return settled;
}

/** The address part that holds the search text of the catalog (US-QS-32, SG-NAV-02). */
const SEARCH_PARAM = "q";

/**
 * The text of the catalog search. It starts with the text of the address (`?q=`), else with `initial`, and follows the
 * typing into the address after the same short pause as the search, by replacing the entry (no new entry per letter,
 * SG-NAV-05). A page of a species opened from a hit is pushed above that entry, so Back lands on the same search
 * (US-QS-32). The write keeps the focus where it is (`keepFocus`). The address is written only when the pause is over:
 * two history changes in one tick (a write, then the page) would let the first one win on screen, so a hit that is
 * pressed within the pause of the last letter returns to the search without it.
 */
export function useSearchText(initial: string | undefined): [string, (text: string) => void] {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get(SEARCH_PARAM) ?? initial ?? "");
  const term = useDebounced(text, 250);
  const written = useRef(text);
  useEffect(() => {
    if (term === written.current) return;
    written.current = term;
    const next = new URLSearchParams(params);
    if (term) next.set(SEARCH_PARAM, term);
    else next.delete(SEARCH_PARAM);
    setParams(next, { replace: true, state: { keepFocus: true } });
  }, [term, params, setParams]);
  return [text, setText];
}

/**
 * Searches after a short pause after typing; the result stays until the next one is there (cached per text). `more` says
 * that more species match than the hits show (FR-BES-24).
 */
export function useSearch(api: string, token: Token, searchText: string) {
  const term = useDebounced(searchText, 250);
  const key = [...SEARCH_KEY, term];
  const load = useCallback((t: string) => searchSpeciesPage(api, t, term), [api, term]);
  const r = useRequest<SpeciesSearch>({
    queryKey: key,
    token,
    load,
    keepPrevious: true,
  });
  return {
    hit: r.value?.species ?? [],
    more: r.value?.more ?? false,
    // The hits of the previous term (`placeholder`) count as loading until the new ones are there (US-QS-07). Not
    // `isFetching`: a background refetch of the term on screen must not flash the status.
    loading: r.status === "pending" || r.placeholder || term !== searchText,
    error: r.error ?? null,
    offline: r.offline,
    retry: r.retry,
  };
}

/** Loads the profile of a species once one is chosen; an error (also "not visible") is shown, never swallowed. */
export function useProfile(api: string, token: Token, id: string | null): Request<SpeciesView> {
  const load = useCallback((t: string) => loadSpecies(api, t, id ?? ""), [api, id]);
  return useRequest({ queryKey: ["catalog", "species", id], token, load, enabled: id !== null });
}

/**
 * Sends the proposal of a species; the search forgets its cached hits and `onSaved` gets the new id (US-BES-01). A refusal
 * comes back to the form; `clear` is how the form removes its notice: a key conflict carries `dismiss`, which frees the key
 * and calls it (US-QS-03).
 */
export function useSend(api: string, token: Token, onSaved: (id: string) => void) {
  const searchChanged = useInvalidate(SEARCH_KEY);
  const keys = useRepeatKey();
  return async (input: Record<string, unknown>, clear: () => void): Promise<ApiError | null> => {
    const t = await token();
    const r = t
      ? await keys.run((key) => propose(api, t, input, { key }), PROPOSE)
      : { ok: false as const, error: SIGN_IN };
    if (!r.ok) return withConflictDismiss(r.error, PROPOSE, clear);
    searchChanged();
    onSaved(r.value.id);
    return null;
  };
}

/**
 * Proposes the rejected species of `id` again (US-BES-10): the form is the body, the key belongs to the species. The profile
 * loads again before the answer returns, so the page behind the layer shows "Vorschlag" when `onSaved` runs; the search and
 * the review list forget their cached state too. A refusal comes back to the form (`review.not_rejected`, a duplicate);
 * for `review.not_rejected` the profile loads again, because the page behind shows a state the server no longer has (P-10).
 */
export function useRepropose(api: string, token: Token, id: string, onSaved: () => void) {
  const searchChanged = useInvalidate(SEARCH_KEY);
  const reviewChanged = useInvalidate(REVIEW_KEY);
  const profileKey = ["catalog", "species", id] as const;
  const reload = useReload(profileKey);
  const keys = useRepeatKey();
  const scope = entityKey("species", id, "repropose");
  return async (input: Record<string, unknown>, clear: () => void): Promise<ApiError | null> => {
    const t = await token();
    const r = t
      ? await keys.run((key) => reproposeSpecies(api, t, { id, input }, { key }), scope)
      : { ok: false as const, error: SIGN_IN };
    if (!r.ok) {
      if (r.error.code === "review.not_rejected") await reload();
      return withConflictDismiss(r.error, scope, clear);
    }
    searchChanged();
    reviewChanged();
    await reload();
    onSaved();
    return null;
  };
}
