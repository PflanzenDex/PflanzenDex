import type { PokedexFilter, PokedexSort } from "@pflanzendex/core";
import { useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import { keptFocus } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { SEARCH_TEXT_PARAM } from "@/shared/platform/routing/place-memory/place-address";

/** The address parts of the browse: `?q=ficus&filter=caught&sort=family` (US-QS-32, F-0143, SG-NAV-02). */
const FILTER_PARAM = "filter";
/** The same part as the arrangement of the species in the menu "Ansicht" of the Sammlung (`sort=difficulty`, US-BES-05). */
const SORT_PARAM = "sort";

/** The filters and sortings the address names; "Alle" and "Alphabetisch" are the defaults and need no address part. */
const NAMED_FILTERS: readonly PokedexFilter[] = ["caught", "species_poor"];
const NAMED_SORTS: readonly PokedexSort[] = ["family", "catch_date", "species_count", "difficulty"];

/** The pause after the last letter before the text is written to the address, so typing does not write per letter (SG-NAV-05). */
const TYPING_PAUSE_MS = 250;

const pick = <T extends string>(named: readonly T[], value: string | null, fallback: T): T =>
  named.find((n) => n === value) ?? fallback;

/**
 * The search text, filter and sorting of the browse of the caught species. They live in the address, so a reload or a stored
 * link shows the same list (US-QS-32, F-0143). A change replaces the entry (no entry per choice, SG-NAV-05) and keeps the
 * focus on the control (`keepFocus`); the state is that flag (and the mark of a page beside its list, `besideList`), so a layer
 * that is open stays open and "Fertig" does not go back over the choice. The search text shows at once and is written to the
 * address after a short pause. An unknown value in the address shows the default, so a list is never empty because of a stale
 * link (P-10).
 */
export function useBrowseAddress() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const filter = pick(NAMED_FILTERS, params.get(FILTER_PARAM), "all");
  const sort = pick(NAMED_SORTS, params.get(SORT_PARAM), "alphabetical");
  const write = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    change(next);
    setParams(next, { replace: true, state: keptFocus(state) });
  };
  const [query, setQuery, forget] = useQuery(params, setParams, state);
  const part = (name: string, value: string, none: string) => (next: URLSearchParams) =>
    value === none ? next.delete(name) : next.set(name, value);
  return {
    query,
    filter,
    sort,
    onQuery: setQuery,
    onFilter: (f: PokedexFilter) => write(part(FILTER_PARAM, f, "all")),
    onSort: (s: PokedexSort) => write(part(SORT_PARAM, s, "alphabetical")),
    /** The reset of a search without a hit: no text and no filter, in one change of the address. */
    reset: () => {
      forget();
      write((next) => {
        next.delete(SEARCH_TEXT_PARAM);
        next.delete(FILTER_PARAM);
      });
    },
  };
}

/**
 * The text of the search field: it starts with the text of the address, follows the typing into the address after the pause
 * and follows the address when another entry shows another text (Back, a stored link). `forget` empties the text without a
 * second write, for a reset that writes the address itself.
 */
function useQuery(
  params: URLSearchParams,
  setParams: SetParams,
  state: unknown,
): [string, (text: string) => void, () => void] {
  const fromAddress = params.get(SEARCH_TEXT_PARAM) ?? "";
  const [text, setText] = useState(fromAddress);
  const [settled, setSettled] = useState(fromAddress);
  // What the address holds or is about to hold: a text that differs from it is a change to write or to follow.
  const written = useRef(fromAddress);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), text ? TYPING_PAUSE_MS : 0);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => {
    if (settled === written.current) return;
    written.current = settled;
    const next = new URLSearchParams(params);
    if (settled) next.set(SEARCH_TEXT_PARAM, settled);
    else next.delete(SEARCH_TEXT_PARAM);
    setParams(next, { replace: true, state: keptFocus(state) });
  }, [settled, params, setParams, state]);
  useEffect(() => {
    if (fromAddress === written.current) return;
    written.current = fromAddress;
    setText(fromAddress);
    setSettled(fromAddress);
  }, [fromAddress]);
  const forget = () => {
    written.current = "";
    setText("");
    setSettled("");
  };
  return [text, setText, forget];
}

type SetParams = ReturnType<typeof useSearchParams>[1];
