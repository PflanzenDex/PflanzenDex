import type { CollectorCard } from "@pflanzendex/core";
import { call, currentTimeZone, type Response } from "@/shared/data";

/** The key of the collector cards in the data layer: the shelf of the layer and the page of one card read the same copy. */
export const COLLECTOR_CARDS_KEY = ["pokedex", "cards"] as const;

/** Loads the collector cards (US-POK-01): the taxonomy tree with the derived ownership, in the zone of the profile. */
export async function loadCards(api: string, token: string): Promise<Response<CollectorCard[]>> {
  const timeZone = encodeURIComponent(currentTimeZone());
  const r = await call<{ cards: CollectorCard[] }>(
    fetch,
    `${api}/pokedex/cards?timeZone=${timeZone}`,
    token,
  );
  return r.ok ? { ok: true, value: r.value.cards } : r;
}
