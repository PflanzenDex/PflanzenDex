import type { OfferDependencies, OfferHealth, OfferMode, OfferType } from "../offer";
import type { OwnSpeciesNames } from "../../social";
import { ANSWER_ACCEPT, ANSWER_DECLINE } from "../../kernel";

/** An open offer of a friend as the database releases it (US-SOZ-09): only what the exchange list needs. */
export interface FriendOffer {
  readonly ownerId: string;
  /** The name as the caller stored it for the friend; `null` = none (P-08). */
  readonly ownerName: string | null;
  readonly offerId: string;
  readonly specimenId: string;
  readonly type: OfferType;
  readonly mode: OfferMode;
  readonly wish: string | null;
  readonly note: string | null;
  /** UTC instant (ISO 8601). */
  readonly offeredAt: string;
  /** The giver shares the photos of this specimen (the photo itself follows with its own story). */
  readonly photosShared: boolean;
}

export type SwapStatus =
  "requested" | "accepted" | "handed_over" | "declined" | "canceled" | "withdrawn";

/** The offered specimen of a swap: its name and whether it is still archived (US-BES-07, P-05). */
export interface OfferedSpecimen {
  readonly name: string;
  readonly archived: boolean;
}

/** One side of a swap as its owner sees it (DM-SOZ-03). */
export interface SwapSide {
  readonly swapId: string;
  readonly role: "giver" | "recipient";
  readonly otherId: string | null;
  readonly otherName: string | null;
  readonly offerId: string;
  /** The offered specimen's name, set by the requests overview on the giver's side of a plant (`null` = none, P-05); absent elsewhere. */
  readonly specimenName?: string | null;
  /** Whether that specimen is still archived, set with `specimenName` (US-BES-07); absent elsewhere. */
  readonly specimenArchived?: boolean;
  /**
   * The species names of the offer. The giver's row holds the real names of its own species; the recipient's row
   * holds them for an approved species only, `null` = unknown (US-SOZ-04 SN-1, P-05, P-08).
   */
  readonly speciesLatin: string | null;
  readonly speciesGerman: string | null;
  readonly type: OfferType;
  readonly mode: OfferMode;
  /**
   * The counter-offer: the display name of the counter specimen's species, never its stored name or marker (US-SOZ-04 SN-2). The giver's row has it for an approved species and the fixed text
   * `UNKNOWN_SPECIES_NAME` for any other; the recipient's own row has the name of its own species. `null` = no counter-offer.
   */
  readonly counterName: string | null;
  readonly counterText: string | null;
  readonly status: SwapStatus;
  readonly requestedAt: string;
  /** The reason a person gave with a decline or cancelation. */
  readonly reason: string | null;
  /** Why the system ended the swap on its own; the screen turns the code into text. */
  readonly cause: SwapCause | null;
  /** The giver changed the counter-offer ("propose something else"). */
  readonly proposal: boolean;
  readonly decidedAt: string | null;
  /** Which sides confirmed the handover (US-SOZ-11); it counts only when both did. */
  readonly confirmedGiver: boolean;
  readonly confirmedRecipient: boolean;
  /** The specimen the giver gave (giver's row) and the one the recipient received (recipient's row). */
  readonly givenSpecimenId: string | null;
  readonly receivedSpecimenId: string | null;
  readonly handedOverAt: string | null;
}

export type SwapCause = "already_given" | "friendship_ended" | "offer_withdrawn";

/** Actions on a swap: the giver accepts, declines, proposes something else or cancels an accepted swap; the requester withdraws. */
export const SWAP_ACTIONS = [
  ANSWER_ACCEPT,
  ANSWER_DECLINE,
  "propose",
  "cancel",
  "withdraw",
] as const;
export type SwapAction = (typeof SWAP_ACTIONS)[number];
export const SWAP_ACTION_PROPOSE = SWAP_ACTIONS[2];
export const SWAP_ACTION_DECLINE = ANSWER_DECLINE;
export const SWAP_ACTION_CANCEL = SWAP_ACTIONS[3];

export type SwapAnswerOutcome =
  "ok" | "not_found" | "not_allowed" | "wrong_state" | "offer_not_open" | "friendship_ended";

export type RequestOutcome =
  | "requested"
  | "offer_unknown"
  | "own_offer"
  | "not_open"
  | "already_requested"
  | "counter_not_allowed"
  | "counter_unknown"
  | "counter_not_shared";

/** A side as the store holds it: a giver's side is shown from `visibleFrom` on (US-TAU-03). */
export interface StoredSwapSide extends SwapSide {
  readonly visibleFrom: string;
}

/** `undone`: both sides are deleted; `window_closed`: the giver can see the request already; `not_found`: no open request of the caller. */
export type UndoOutcome = "undone" | "window_closed" | "not_found";

/** Port for persistence and for the release of friends' offers; the adapter lives in `db` (AB-1, P-04, P-05). */
export interface ExchangeStore {
  /** Open offers of confirmed friends, shared specimens only, newest first; the database decides (P-05). */
  friendOffers(userId: string): Promise<readonly FriendOffer[]>;
  /** Creates both sides in one step; the giver sees the request from `visibleFrom` on (US-TAU-03). Nothing is written unless `requested`. */
  request(
    userId: string,
    offerId: string,
    counter: { readonly specimenId: string | null; readonly text: string | null },
    visibleFrom: string,
  ): Promise<{ readonly outcome: RequestOutcome; readonly swapId: string | null }>;
  /**
   * Takes back the caller's own open request (a Yes) while the giver cannot see it yet (US-TAU-02): both sides are
   * deleted. `window_closed` when `visibleFrom` has passed (nothing is deleted); `not_found` for a missing or foreign one.
   */
  undoRequest(userId: string, offerId: string, now: string): Promise<UndoOutcome>;
  /**
   * Every side of the caller's swaps, newest first, with `visibleFrom`. Core decides what the giver sees of it
   * (`visibleSides`); the store does not hide rows.
   */
  list(userId: string): Promise<readonly StoredSwapSide[]>;
  /** The offered specimen of each giver's accepted or handed-over plant, by swap ID (P-05); a gone specimen is absent. */
  offeredNames(userId: string): Promise<ReadonlyMap<string, OfferedSpecimen>>;
  /** Answers or changes a swap; both sides change together, nothing is written on a refusal. */
  answer(
    userId: string,
    swapId: string,
    change: { action: SwapAction; reason: string | null; proposal: string | null },
  ): Promise<{ readonly outcome: SwapAnswerOutcome; readonly status: SwapStatus | null }>;
  /** From whom the caller received the given specimens (US-SOZ-13); specimens that were not received are missing. */
  provenanceFor(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, { readonly from: string | null; readonly date: string }>>;
  /** Cancels the open swaps of the caller whose friendship is gone; the number of canceled swaps. */
  cancelOrphaned(userId: string): Promise<number>;
}

/** What the wishlist can say about a species without handing its list over (FR-WUN-07): a yes or no per Latin name. */
export interface WishHints {
  /** The subset of `latinNames` that is on the caller's open wishlist. */
  onWishlist(userId: string, latinNames: readonly string[]): Promise<ReadonlySet<string>>;
  /**
   * The reasoning the caller wrote for the open wish of a species, as written (US-TAU-04); a species without a wish or
   * without a reasoning is missing. Own data of the caller, asked per species and never as a list (FR-WUN-07).
   */
  reasoningOf(userId: string, latinNames: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/** Species and name of a shared specimen of a friend, read as the owner after the database released it. */
export interface OfferFacts {
  describe(
    ownerId: string,
    specimenIds: readonly string[],
  ): Promise<
    readonly {
      readonly id: string;
      readonly name: string;
      readonly speciesLatin: string | null;
      readonly speciesGerman: string | null;
    }[]
  >;
}

/** What the exchange needs from the neighbouring modules (ADR 0012); the app root wires it. */
export interface ExchangeDependencies {
  readonly swaps: ExchangeStore;
  readonly facts: OfferFacts;
  /** Treatments and phases of the friend's specimen: same ports as the offer, asked as the owner. */
  readonly treatments: OfferDependencies["treatments"];
  readonly phases: OfferDependencies["phases"];
  readonly mine: OwnSpeciesNames;
  readonly wishes: WishHints;
}

/** An offer of a friend with what is derived on every read (P-01). */
export interface ExchangeOffer extends FriendOffer {
  readonly specimenName: string | null;
  readonly speciesLatin: string | null;
  readonly speciesGerman: string | null;
  readonly health: OfferHealth;
  readonly phase: "growth" | "dormancy" | null;
  /** The chip "you lack it": the species is not among the caught ones; `null` = the species is unknown (P-08). */
  readonly lack: boolean | null;
  /** The species is on the caller's own wishlist; the list itself is never transmitted (FR-WUN-07). */
  readonly onWishlist: boolean;
  /** The caller has an open request for this offer already. */
  readonly requested: boolean;
}
