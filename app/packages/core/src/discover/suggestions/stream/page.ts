// The page of the stack (US-ENT-12): up to `limit` draws, each at its position in the stack. The held cards count as
// history of the damping window and are never drawn again; the cards drawn on this page count the same way.
import type { CollectorCard } from "../../../pokedex";
import { wishNameKey } from "../../../wishlist";
import { drawOne, type Drawn, type Entry } from "./draw";
import { DAMPING_WINDOW, type Mix } from "./mix";
import { hashOf } from "./random";

export interface PageInput {
  /** The candidates of the request (the zone already applied), held cards included. */
  readonly pool: readonly Entry[];
  readonly mix: Mix;
  /** The state of the account (decisions, postponements, recent decisions): the seed without the position. */
  readonly state: string;
  readonly limit: number;
  /** The Latin names the client holds, in stack order; their count is the start of the position. */
  readonly hold: readonly string[];
  /** The catalog cards of the recent decisions and of the held names, oldest first (the history of the window). */
  readonly history: readonly CollectorCard[];
}

export interface PageOutput {
  readonly cards: readonly Drawn[];
  /** Whether a candidate is left beyond the held cards and this page. */
  readonly more: boolean;
}

/** Draws the page: the position of each draw is the held count plus the cards already drawn (US-ENT-12). */
export function drawPage(input: PageInput): PageOutput {
  const held = new Set(input.hold.map(wishNameKey));
  let available = input.pool.filter((e) => !held.has(wishNameKey(e.card.species)));
  const history: CollectorCard[] = [...input.history];
  const cards: Drawn[] = [];
  for (let i = 0; i < input.limit && available.length > 0; i++) {
    const position = input.hold.length + cards.length;
    const window = history.slice(-DAMPING_WINDOW);
    const picked = drawOne(
      available,
      { mix: input.mix, window },
      hashOf(`${input.state}|${position}`),
    );
    if (!picked) break;
    cards.push(picked);
    history.push(picked.card);
    // The draw returns a copy of the entry, so the card leaves the pool by its species, not by identity.
    available = available.filter((e) => e.card.species !== picked.card.species);
  }
  return { cards, more: available.length > 0 };
}
