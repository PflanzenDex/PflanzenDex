import type { OfferMode, OfferType } from "../offer";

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
