import { useCallback } from "react";
import { isApprovedSpecies, type Correction } from "@pflanzendex/core";
import {
  entityKey,
  SIGN_IN,
  useInvalidate,
  useReload,
  useRepeatKey,
  useRequest,
  withConflictDismiss,
  type ApiError,
} from "../../../shared/data";
import { REVIEW_KEY } from "../../review/review-case/use-case-actions";
import type { SpeciesView } from "../../species-api";
import { loadOwnCorrections, proposeTradeName, type TradeNameInput } from "./trade-name-api";

type Token = () => Promise<string | undefined>;

const OWN_CORRECTIONS_KEY = ["catalog", "corrections", "mine"] as const;

/** The states of a proposal the entry shows: an accepted name is on the entry itself, a withdrawn one is gone. */
const SHOWN: readonly Correction["status"][] = ["open", "rejected"];

/**
 * The keeper's own trade-name proposals for the entry (US-VAR-01). Only an approved cultivar entry takes one, so only such
 * an entry asks. `waiting` holds the page until the list is there, so nothing is put above content that shows (US-QS-14).
 */
export function useOwnTradeNames(api: string, token: Token, species: SpeciesView | undefined) {
  const id = species?.cultivar && isApprovedSpecies(species) ? species.id : null;
  const load = useCallback((t: string) => loadOwnCorrections(api, t), [api]);
  const r = useRequest({
    queryKey: OWN_CORRECTIONS_KEY,
    token,
    load,
    enabled: id !== null,
  });
  const all = (id === null ? undefined : r.value) ?? [];
  return {
    id,
    waiting: id !== null && r.status === "pending",
    error: id !== null && r.status === "error" ? r.error : undefined,
    proposals: all.filter(
      (c) => c.speciesId === id && c.field === "tradeName" && SHOWN.includes(c.status),
    ),
    retry: r.retry,
  };
}

/**
 * Sends a trade-name proposal for the entry (US-VAR-01). The keeper's list loads again before the answer returns, so the
 * page behind the layer shows it as waiting when the layer closes; the review queue forgets its cached state. A refusal
 * comes back to the form, which keeps the input; `clear` removes its notice when a key conflict is dismissed (US-QS-03).
 */
export function useProposeTradeName(api: string, token: Token, speciesId: string) {
  const listChanged = useReload(OWN_CORRECTIONS_KEY);
  const queueChanged = useInvalidate(REVIEW_KEY);
  const keys = useRepeatKey();
  const scope = entityKey("species", speciesId, "trade-name");
  return async (input: TradeNameInput, clear: () => void): Promise<ApiError | null> => {
    const t = await token();
    const r = t
      ? await keys.run((key) => proposeTradeName(api, t, { speciesId, ...input }, { key }), scope)
      : { ok: false as const, error: SIGN_IN };
    if (!r.ok) return withConflictDismiss(r.error, scope, clear);
    queueChanged();
    await listChanged();
    return null;
  };
}
