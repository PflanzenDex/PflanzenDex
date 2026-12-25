import { useEffect, useState } from "react";
import type { Species, SpeciesHit } from "@pflanzendex/core";
import { useRememberSearch } from "@/shared/lists/recent-searches/use-recent-searches";
import { errorText } from "@/shared/lib/error-text";

export type Token = () => Promise<string | undefined>;
type Found<T> = { ok: true; value: T } | { ok: false; error: { code: string } };

/** The catalog calls, handed in by the app: the shell does not import the catalog module (ADR 0003). */
export interface SpeciesLookup {
  readonly search: (
    api: string,
    token: string,
    text: string,
  ) => Promise<Found<readonly SpeciesHit[]>>;
  readonly load: (api: string, token: string, id: string) => Promise<Found<Species>>;
}

/**
 * Hits for the typed text after a short pause; an empty text asks nothing. `answered` says that the answer belongs to the
 * text typed now: until then no "no hit" line is shown for it (issue 1964).
 */
export function useSpeciesHits(lookup: SpeciesLookup, api: string, token: Token, text: string) {
  const [state, setState] = useState<{
    term: string;
    hits: readonly SpeciesHit[];
    failed: boolean;
  }>({ term: "", hits: [], failed: false });
  // "Erneut versuchen" after a failed search asks the same text again (SG-STATE-03).
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const term = text.trim();
    if (!term) return;
    let current = true;
    const timer = setTimeout(() => {
      void (async () => {
        const t = await token();
        if (!t) return;
        const r = await lookup.search(api, t, term);
        if (current) setState({ term, hits: r.ok ? r.value : [], failed: !r.ok });
      })();
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [lookup, api, token, text, attempt]);
  const term = text.trim();
  return {
    retry: () => setAttempt((n) => n + 1),
    hits: term ? state.hits : [],
    failed: term ? state.failed : false,
    answered: term !== "" && state.term === term,
  };
}

/**
 * The pick of a suggestion: loads its species and hands it on. The typed query that led to it is saved as a recent search
 * (US-ENT-13); a failed load says why and saves nothing (P-10).
 */
export function usePickSpecies(args: {
  lookup: SpeciesLookup;
  api: string;
  token: Token;
  text: string;
  onPick: (species: Species) => void;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const remember = useRememberSearch();
  const pick = async (id: string) => {
    const t = await args.token();
    if (!t) return;
    const r = await args.lookup.load(args.api, t, id);
    if (!r.ok) {
      setRefused(errorText(r.error.code));
      return;
    }
    setRefused(null);
    remember(args.text);
    args.onPick(r.value);
  };
  return { refused, pick };
}
