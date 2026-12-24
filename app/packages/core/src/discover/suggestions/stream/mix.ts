// The learning mix of the stack (US-ENT-12): how the keeper's Yes and No decisions shape the next cards. All shares and
// factors are starting values from a simulation with assumed tastes on the seed catalog (909 species), not proven numbers
// (P-08); they stand in this one place. Only genus and family count here: light zone, difficulty and space do not
// weigh the order of the stack (the space reason still shows).
import type { CollectorCard } from "../../../pokedex";
import { countOf, tallyOf, type Tally } from "../../preferences";
import { wishNameKey } from "../../../wishlist";
import type { Postponement } from "../../postponement";

/** Share of the cards that resemble liked plants, once the keeper has a Yes (starting value). */
export const NEAR_SHARE = 0.5;
/** Share of the cards from a family nobody has touched (starting value). */
export const FRESH_SHARE = 0.2;
/** A genus is near when its like rate is above this factor times the keeper's average (starting value). */
export const NEAR_FACTOR = 1.15;
/** The last cards of the stack that damp a repeat (starting value). */
export const DAMPING_WINDOW = 6;
/** Weight of a card of the same genus in the window (starting value); near cards keep more of it. */
export const DAMPING_GENUS = 0.2;
export const DAMPING_GENUS_NEAR = 0.5;
/** Weight of a card of the same family in the window (starting value). */
export const DAMPING_FAMILY = 0.7;
/** Decisions after a "Später" until it weighs half of a new card (starting value; the weight is (d/(d+30))²/n). */
export const LATER_DECISIONS = 30;

/** The Yes and No decisions of the account: the names, and their tally per genus and family. */
export interface Taste {
  readonly yes: number;
  readonly no: number;
  readonly tally: Tally;
}

/** The learning mix of one request: the taste, the families that are not fresh and the put-off species. */
export interface Mix {
  readonly taste: Taste;
  /** Whether the keeper has a Yes: before it the draw is plain random (US-ENT-12). */
  readonly hasYes: boolean;
  /** Family of a card that nobody has touched yet (no caught species, decision, wish or postponement). */
  readonly fresh: (family: string | null) => boolean;
  /** The postponements by name key. */
  readonly postponed: ReadonlyMap<string, Postponement>;
}

/** Pseudo-decisions behind the average like rate: one Yes and four No, so the average starts at one half (US-ENT-12). */
const AVERAGE_PRIOR = 5;
/** Weight of the average in the like rate of a family, in pseudo-decisions (starting value). */
const FAMILY_PRIOR = 4;
/** Weight of the family rate in the like rate of a genus, in pseudo-decisions (starting value). */
const GENUS_PRIOR = 2;

/** The average like rate of the keeper, smoothed with five pseudo-decisions at one half (US-ENT-12). */
export function averageOf(yes: number, no: number): number {
  return (yes + 1) / (yes + no + AVERAGE_PRIOR);
}

/** The smoothed like rate of a species: its genus, from its family, from the average (US-ENT-05). */
export function likeOf(taste: Taste, card: CollectorCard): number {
  const average = averageOf(taste.yes, taste.no);
  const family = countOf(taste.tally, "family", card.family);
  const familyRate =
    (family.yes + FAMILY_PRIOR * average) / (family.yes + family.no + FAMILY_PRIOR);
  const genus = countOf(taste.tally, "genus", card.genus);
  return (genus.yes + GENUS_PRIOR * familyRate) / (genus.yes + genus.no + GENUS_PRIOR);
}

/** The weight factor of a put-off species: (d/(d+30))² / n, and 1 for a species never put off (US-ENT-12). */
export function laterFactorOf(postponed: Postponement | undefined): number {
  if (!postponed) return 1;
  const share = postponed.since / (postponed.since + LATER_DECISIONS);
  return (share * share) / postponed.times;
}

/** Builds the mix of a request from the account's decisions, its catalog cards and its postponements. */
export function mixOf(input: {
  readonly cards: readonly CollectorCard[];
  readonly yes: readonly string[];
  readonly no: readonly string[];
  readonly names: readonly string[];
  readonly postponed: readonly Postponement[];
}): Mix {
  const byKey = new Map(input.cards.map((c) => [wishNameKey(c.species), c]));
  const familyOf = (name: string) => byKey.get(wishNameKey(name))?.family ?? null;
  const taken = new Set<string>();
  for (const card of input.cards)
    if (card.state === "caught" && card.family) taken.add(card.family);
  for (const name of input.names) taken.add(familyOf(name) ?? "");
  for (const p of input.postponed) taken.add(familyOf(p.name) ?? "");
  taken.delete("");
  return {
    taste: {
      yes: input.yes.length,
      no: input.no.length,
      tally: tallyOf(input.cards, { yes: input.yes, no: input.no }),
    },
    hasYes: input.yes.length > 0,
    fresh: (family) => family !== null && !taken.has(family),
    postponed: new Map(input.postponed.map((p) => [wishNameKey(p.name), p])),
  };
}
