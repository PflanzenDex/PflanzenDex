import { appError, failed, ok, type Result } from "../../kernel";
import { normalize } from "../species/naming/name";
import { TRADE_NAME_MAX, type Correction, type CorrectionStore } from "./types";

// US-VAR-01 (issue 3440): a keeper proposes a trade name for an approved cultivar. It is stored as an open correction of
// the field `tradeName`; nothing of the entry changes until a reviewer accepts it.

export interface TradeNameProposal {
  readonly speciesId: string;
  readonly value: string | null;
  readonly reason: string;
  readonly source: string | null;
}

const invalidValue = () =>
  appError("input.invalid", { details: [{ field: "value", code: "input.invalid" }] });

/**
 * Checks the proposal in the order of the user's view: the value first (required, at most 160 characters, with a letter
 * or digit so that it folds to a name), then the entry (it must be an approved cultivar; a name it holds already is
 * refused), then the store. The folded name decides the duplicate, so "Albo-Variegata" and "albo variegata" are one
 * proposal (P-03).
 */
export async function proposeTradeName(
  store: CorrectionStore,
  userId: string,
  p: TradeNameProposal,
): Promise<Result<Correction>> {
  if (p.value === null || Array.from(p.value).length > TRADE_NAME_MAX) {
    return failed(invalidValue());
  }
  const norm = normalize(p.value);
  if (norm === "") return failed(invalidValue());
  const target = await store.tradeNameTarget(userId, p.speciesId, norm);
  if (!target) return failed(appError("species.not_found"));
  if (target.cultivar === null) {
    return failed(
      appError("input.invalid", { details: [{ field: "field", code: "input.invalid" }] }),
    );
  }
  if (target.holds) return failed(appError("correction.no_change"));
  const created = await store.create(userId, {
    speciesId: p.speciesId,
    field: "tradeName",
    proposedValue: p.value,
    reason: p.reason,
    source: p.source,
    norm,
  });
  if ("duplicate" in created) {
    return failed(appError("correction.duplicate_open", { data: { id: created.duplicate } }));
  }
  return ok(created);
}
