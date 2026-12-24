import type { ErrorCode } from "@pflanzendex/core";

// HTTP status of the swap error codes (US-SOZ-10 adds swap.counter_closed). Spread into the table in error-http.ts.
export const SWAP_STATUS: Partial<Record<ErrorCode, 404 | 409>> = {
  "swap.not_found": 404,
  "swap.not_allowed": 409,
  "swap.wrong_state": 409,
  "swap.friendship_ended": 409,
  "swap.not_visible_yet": 409,
  "swap.recipient_marker_needed": 409,
  "swap.own_offer": 409,
  "swap.already_requested": 409,
  "swap.counter_not_allowed": 409,
  "swap.counter_not_shared": 409,
  "swap.counter_closed": 409,
  "swap.undo_window_closed": 409,
};
