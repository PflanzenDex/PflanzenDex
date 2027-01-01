import { normalize, type Species } from "../species";
import type { TradeNameRecord, TradeNameSource } from "../species/link-types";
import type { Reproposal, ReviewCase } from "../types";

/**
 * A trade name of the proposal with the source that states it, and the Latin name it was listed under before a rename
 * (US-VAR-01). A rename clears the sources; the names stay, so the reviewer sees where they came from.
 */
export interface ReviewTradeName {
  readonly name: string;
  readonly source: Omit<TradeNameSource, "name"> | null;
  /** The Latin name the name was listed under before the rename; `null` when it never came from another name. */
  readonly fromName: string | null;
}

/**
 * The Latin name a trade name was listed under before the oldest rename that kept it: the first earlier value that held
 * the name (US-VAR-01). `null` when no earlier value held it, or when the Latin name only changed its quotes or case.
 */
function fromNameOf(
  name: string,
  earlier: readonly Reproposal[],
  latinName: string,
): string | null {
  const key = normalize(name);
  const held = earlier.find((h) => h.previousTradeNames.some((n) => normalize(n) === key));
  const origin = held?.previous.latinName ?? "";
  return origin !== "" && normalize(origin) !== normalize(latinName) ? origin : null;
}

/** The trade names of one entry, each with the Latin name it came from (US-VAR-01); none without species content. */
export function tradeNamesOf(
  reviewCase: ReviewCase,
  content: Species | null,
  records: readonly TradeNameRecord[],
  history: readonly Reproposal[],
): ReviewTradeName[] {
  if (content === null) return [];
  const latinName = content.latinName;
  const earlier = history.filter((h) => h.caseId === reviewCase.id);
  return records
    .filter((r) => r.speciesId === reviewCase.objectId)
    .map((r) => ({
      name: r.name,
      source: r.source,
      fromName: fromNameOf(r.name, earlier, latinName),
    }));
}
