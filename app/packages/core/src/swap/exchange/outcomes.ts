export type SwapAnswerOutcome =
  | "ok"
  | "not_found"
  | "not_allowed"
  | "wrong_state"
  | "offer_not_open"
  | "friendship_ended"
  | "not_visible_yet";

/** Outcome of changing the counter-offer of an open request (issue 2999); nothing is written unless `ok`. */
export type SwapCounterOutcome =
  | "ok"
  | "not_found"
  | "not_allowed"
  | "counter_closed"
  | "friendship_ended"
  | "counter_not_allowed"
  | "counter_unknown"
  | "counter_not_shared";

export type RequestOutcome =
  | "requested"
  | "offer_unknown"
  | "own_offer"
  | "not_open"
  | "already_requested"
  | "counter_not_allowed"
  | "counter_unknown"
  | "counter_not_shared";
