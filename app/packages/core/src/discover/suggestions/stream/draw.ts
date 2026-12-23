// One draw of the stack (US-ENT-12): a kind of card by its share (near, fresh, open), then one card of that kind by its
// weight. Before the first Yes every card is equally likely, except a put-off card, which waits. Pure: the seed comes in
// as a number; no clock, no Math.random.
import type { CollectorCard } from "../../../pokedex";
import { wishNameKey } from "../../../wishlist";
import { pickOf, randomOf } from "./random";
import {
  DAMPING_FAMILY,
  DAMPING_GENUS,
  DAMPING_GENUS_NEAR,
  FRESH_SHARE,
  NEAR_FACTOR,
  NEAR_SHARE,
  averageOf,
  laterFactorOf,
  likeOf,
  type Mix,
} from "./mix";

export type Kind = "near" | "fresh" | "open";

/** A candidate with the values the draw weighs, computed once per request (US-ENT-12). */
export interface Entry {
  readonly card: CollectorCard;
  /** The smoothed like rate of the species (US-ENT-05). */
  readonly like: number;
  readonly near: boolean;
  readonly fresh: boolean;
  /** The factor of a put-off species; 1 for a species never put off. */
  readonly later: number;
  /** 1 / √(candidate species of its genus). */
  readonly spread: number;
}

/** What the draw reads besides the pool: the learning mix and the last cards of the stack (the damping window). */
export interface DrawContext {
  readonly mix: Mix;
  readonly window: readonly CollectorCard[];
}

const KINDS: readonly Kind[] = ["near", "fresh", "open"];
/** The share of each kind once the keeper has a Yes; the open kind takes the rest (starting values). */
const SHARES: readonly number[] = [NEAR_SHARE, FRESH_SHARE, 1 - NEAR_SHARE - FRESH_SHARE];

/** The kind of the card a draw with `seed` deals (US-ENT-12): by the shares, and open before the first Yes. */
export function kindOf(seed: number, hasYes: boolean): Kind {
  if (!hasYes) return "open";
  return KINDS[pickOf(SHARES, randomOf(seed)())] ?? "open";
}

/** The number of candidate species per genus (a card without a genus counts alone). */
export function genusSizesOf(candidates: readonly CollectorCard[]): Map<string, number> {
  const sizes = new Map<string, number>();
  for (const c of candidates) {
    if (c.genus !== null) sizes.set(c.genus, (sizes.get(c.genus) ?? 0) + 1);
  }
  return sizes;
}

/** The entries of the pool with their like rate, kinds and factors (US-ENT-12). */
export function entriesOf(
  cards: readonly CollectorCard[],
  mix: Mix,
  sizes: ReadonlyMap<string, number>,
): Entry[] {
  const average = averageOf(mix.taste.yes, mix.taste.no);
  return cards.map((card) => {
    const like = likeOf(mix.taste, card);
    const size = card.genus === null ? 1 : (sizes.get(card.genus) ?? 1);
    return {
      card,
      like,
      near: mix.hasYes && like > NEAR_FACTOR * average,
      fresh: mix.fresh(card.family),
      later: laterFactorOf(mix.postponed.get(wishNameKey(card.species))),
      spread: 1 / Math.sqrt(size),
    };
  });
}

/** The weight of an entry as a card of the kind, before its factors (US-ENT-12); zero when it is not of the kind. */
function kindWeight(e: Entry, kind: Kind): number {
  if (kind === "near") return e.near ? e.like * e.like : 0;
  if (kind === "fresh") return e.fresh ? 1 : 0;
  return e.like;
}

/** The damping of a card by the last cards of the stack: the same genus less, the same family a little less. */
function dampOf(e: Entry, kind: Kind, window: readonly CollectorCard[]): number {
  const genus = kind === "near" ? DAMPING_GENUS_NEAR : DAMPING_GENUS;
  let factor = 1;
  for (const w of window) {
    if (e.card.genus !== null && w.genus === e.card.genus) factor *= genus;
    if (e.card.family !== null && w.family === e.card.family) factor *= DAMPING_FAMILY;
  }
  return factor;
}

/** The weight of an entry for a kind; before the first Yes it is plain random, with only the put-off factor. */
function weightOf(e: Entry, kind: Kind, ctx: DrawContext): number {
  if (!ctx.mix.hasYes) return e.later;
  const base = kindWeight(e, kind);
  if (base === 0) return 0;
  return base * e.spread * e.later * dampOf(e, kind, ctx.window);
}

/** The put-off species the keeper put off longest ago: dealt when no other card has a weight (US-ENT-12). */
function longestPostponed(pool: readonly Entry[], mix: Mix): Entry | null {
  let best: Entry | null = null;
  let oldest = Number.POSITIVE_INFINITY;
  for (const e of pool) {
    const at = mix.postponed.get(wishNameKey(e.card.species))?.postponedAt.getTime();
    if (at !== undefined && at < oldest) {
      best = e;
      oldest = at;
    }
  }
  return best;
}

/** A card as the draw dealt it: the entry and the kind it was dealt as (the kind sets its reasons, US-ENT-12). */
export type Drawn = Entry & { readonly kind: Kind };

/**
 * One card of the pool, drawn with `seed`: first the kind by its share, then the card of that kind by its weight. When
 * no card of the kind has a weight, the open kind takes the draw; when nothing has a weight, the longest put-off card
 * comes, as an open card. `null` only for an empty pool.
 */
export function drawOne(pool: readonly Entry[], ctx: DrawContext, seed: number): Drawn | null {
  const gen = randomOf(seed);
  // The first number of the seed chose the kind (`kindOf`); the next ones pick the card.
  gen();
  const kind = kindOf(seed, ctx.mix.hasYes);
  const kinds: readonly Kind[] = kind === "open" ? ["open"] : [kind, "open"];
  for (const k of kinds) {
    const i = pickOf(
      pool.map((e) => weightOf(e, k, ctx)),
      gen(),
    );
    const picked = pool[i];
    if (picked) return { ...picked, kind: k };
  }
  const longest = longestPostponed(pool, ctx.mix);
  return longest ? { ...longest, kind: "open" } : null;
}
