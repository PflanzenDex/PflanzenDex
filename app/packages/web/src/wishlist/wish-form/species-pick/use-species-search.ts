import { useEffect, useState } from "react";
import type { SpeciesHit } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { searchSpecies } from "../../../catalog";
import table from "../../wishlist.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * What the search of the typed text found (issue 1964): nothing typed, a search for the text that runs, hits, no hit or a
 * failed request. A result counts only for the text it was asked for, so an old answer never speaks for a new text.
 */
export type Outcome =
  | { kind: "idle" }
  | { kind: "searching" }
  | { kind: "hits"; hits: readonly SpeciesHit[] }
  | { kind: "none" }
  | { kind: "failed" };

type Result = { term: string; attempt: number; hits: readonly SpeciesHit[] | null };

/** The hits of one search; `null` when the request failed or no token is there: a failure is never "no hit" (issue 1964). */
async function searchOnce(
  api: string,
  token: Token,
  term: string,
): Promise<readonly SpeciesHit[] | null> {
  try {
    const t = await token();
    const r = t ? await searchSpecies(api, t, term) : null;
    return r?.ok ? r.value : null;
  } catch {
    // Shown as "Suche nicht möglich." with a retry, never as a search without hits.
    return null;
  }
}

/** Hits for the typed text after a short pause; an empty text asks nothing. `retry` asks the same text again. */
export function useSearch(api: string, token: Token, text: string) {
  const term = text.trim();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>({ term: "", attempt: -1, hits: null });
  useEffect(() => {
    if (!term) return;
    let current = true;
    const timer = setTimeout(() => {
      void searchOnce(api, token, term).then((hits) => {
        if (current) setResult({ term, attempt, hits });
      });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [api, token, term, attempt]);
  const outcome: Outcome = !term
    ? { kind: "idle" }
    : result.term !== term || result.attempt !== attempt
      ? { kind: "searching" }
      : result.hits === null
        ? { kind: "failed" }
        : result.hits.length === 0
          ? { kind: "none" }
          : { kind: "hits", hits: result.hits };
  // While a new text is searched, the hits of the last answer stay in place (no flicker); no-hit and failure are never
  // shown for the new text before its answer.
  const lastHits = outcome.kind === "searching" && result.hits ? result.hits : [];
  return { outcome, lastHits, retry: () => setAttempt((n) => n + 1) };
}

/** The one message of the status line: the no-hit text, the failure or the instruction (issue 1964). */
export function statusText(outcome: Outcome, query: string): string {
  if (outcome.kind === "none") return ui("pick.noHit", { query });
  if (outcome.kind === "failed") return ui("pick.failed");
  return ui("pick.hint");
}
