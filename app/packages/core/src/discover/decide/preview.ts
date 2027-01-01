// What adopting a Yes or a No of Discover writes today, read for the drafts inbox (US-KI-09, KI-R3, issue 3450). It writes
// nothing and derives with the same functions as `discover.decide`.
import { candidatesFor } from "../suggestions/suggestions";
import type { SuggestionsDependencies } from "../suggestions";
import { cardLookup, wishValuesOf } from "./wish-of";

/** The values of the wish with the name of the target zone instead of its id; `null` = unknown (P-08). */
export interface DiscoverPreviewValues {
  readonly german: string | null;
  readonly zoneName: string | null;
  readonly difficulty: number | null;
  readonly reasoning: string;
  readonly imageUrl: string | null;
  readonly imageSource: string | null;
  readonly license: string | null;
}

export type DiscoverPreview =
  | { readonly outcome: "writes"; readonly values: DiscoverPreviewValues }
  /** Adopting writes nothing. */
  | { readonly outcome: "already_wished" }
  /** Adopting is refused with `discover.not_suggested`. */
  | { readonly outcome: "not_suggested" };

/**
 * One preview per species, in their order, from ONE read of the account (P-04, NFR-12). No value of the wish depends on
 * the time zone of the keeper (it only dates the catches and the decision), so UTC reads the account.
 */
export async function discoverPreview(
  deps: SuggestionsDependencies,
  userId: string,
  species: readonly string[],
): Promise<readonly DiscoverPreview[]> {
  if (species.length === 0) return [];
  const account = await candidatesFor(deps, userId, "UTC");
  const cardOf = cardLookup(account);
  return species.map((name) => {
    const card = cardOf(name);
    if (typeof card === "string") return { outcome: card };
    const { targetZoneId, ...values } = wishValuesOf(card, account.stock);
    const zoneName = account.stock.find((z) => z.zoneId === targetZoneId)?.name ?? null;
    return { outcome: "writes", values: { ...values, zoneName } };
  });
}
