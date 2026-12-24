// Same shapes as the interfaces in `core` (structurally equal; `db` does not import `core`).
export interface FriendOfferRow {
  readonly ownerId: string;
  /** The name as the caller stored it for the friend; `null` = none (P-08). */
  readonly ownerName: string | null;
  readonly offerId: string;
  readonly specimenId: string;
  readonly type: "cutting" | "plant" | "offshoot";
  readonly mode: "swap" | "give_away";
  readonly wish: string | null;
  readonly note: string | null;
  readonly offeredAt: string;
  readonly photosShared: boolean;
}

export type RequestOutcome =
  | "requested"
  | "offer_unknown"
  | "own_offer"
  | "not_open"
  | "already_requested"
  | "counter_not_allowed"
  | "counter_unknown"
  | "counter_not_shared";

export interface RequestResult {
  readonly outcome: RequestOutcome;
  readonly swapId: string | null;
}

/** `undone`, `window_closed` (the giver sees the request already) or `not_found` (no open request of mine on the offer). */
export type UndoResult = "undone" | "window_closed" | "not_found";

/** One side of a swap as its owner sees it. */
export interface SwapRow {
  readonly swapId: string;
  readonly role: "giver" | "recipient";
  readonly otherId: string | null;
  readonly otherName: string | null;
  readonly offerId: string;
  readonly speciesLatin: string | null;
  readonly speciesGerman: string | null;
  readonly type: "cutting" | "plant" | "offshoot";
  readonly mode: "swap" | "give_away";
  readonly counterName: string | null;
  readonly counterText: string | null;
  readonly status: "requested" | "accepted" | "handed_over" | "declined" | "canceled" | "withdrawn";
  readonly requestedAt: string;
  /** The instant the giver sees the request (US-TAU-03): the request time, or 8 s later for a Yes. */
  readonly visibleFrom: string;
  /** The last change of the counter-offer that the giver can see (US-SOZ-10); `null` = never changed. */
  readonly counterChangedAt: string | null;
  /** The reason a person gave with a decline or cancelation. */
  readonly reason: string | null;
  /** Why the system ended the swap: another request was accepted, the friendship ended, the offer was withdrawn. */
  readonly cause: "already_given" | "friendship_ended" | "offer_withdrawn" | null;
  /** The giver changed the counter-offer ("propose something else"). */
  readonly proposal: boolean;
  readonly decidedAt: string | null;
  readonly confirmedGiver: boolean;
  readonly confirmedRecipient: boolean;
  /** The specimen the giver gave (giver's row) and the one the recipient received (recipient's row). */
  readonly givenSpecimenId: string | null;
  readonly receivedSpecimenId: string | null;
  readonly handedOverAt: string | null;
}

/** What an answer changes: the action, the optional reason (decline, cancel) and the proposal (propose). */
export interface SwapChange {
  readonly action: SwapAction;
  readonly reason: string | null;
  readonly proposal: string | null;
}

export type SwapAction = "accept" | "decline" | "propose" | "cancel" | "withdraw";
export type AnswerOutcome =
  | "ok"
  | "not_found"
  | "not_allowed"
  | "wrong_state"
  | "offer_not_open"
  | "friendship_ended"
  | "not_visible_yet";
export interface AnswerResult {
  readonly outcome: AnswerOutcome;
  readonly status: SwapRow["status"] | null;
}

/** The counter-offer of a request: a specimen of the caller and/or a text; `null` = none. */
export interface SwapCounter {
  readonly specimenId: string | null;
  readonly text: string | null;
}

/** The outcomes of `change_swap_counter()` (US-SOZ-10); `changed` is false for a refusal and for an unchanged counter-offer. */
export type CounterOutcome =
  | "ok"
  | "not_found"
  | "not_allowed"
  | "counter_closed"
  | "friendship_ended"
  | "counter_not_allowed"
  | "counter_unknown"
  | "counter_not_shared";

export interface CounterResult {
  readonly outcome: CounterOutcome;
  readonly changed: boolean;
}

export const SWAP_COLUMNS = `swap_id as "swapId", role, other_id as "otherId", other_name as "otherName", offer_id as "offerId",
  species_latin as "speciesLatin", species_german as "speciesGerman", type, mode, counter_name as "counterName",
  counter_text as "counterText", status,
  to_char(requested_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "requestedAt", reason, cause, proposal,
  to_char(visible_from at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "visibleFrom",
  to_char(counter_changed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "counterChangedAt",
  to_char(decided_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "decidedAt",
  confirmed_giver as "confirmedGiver", confirmed_recipient as "confirmedRecipient",
  given_specimen_id as "givenSpecimenId", received_specimen_id as "receivedSpecimenId",
  to_char(handed_over_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "handedOverAt"`;
