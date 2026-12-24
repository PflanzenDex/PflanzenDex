// Types of the stack of Discover (US-ENT-12): the page, the cards the client holds and the port of the postponements.
import type { PostponementStore } from "../../postponement";
import type { NoSuggestions, Suggestion, SuggestionsDependencies, ZoneFilter } from "../types";

/** Cards per page when the request gives no limit (US-ENT-12, starting value). */
export const STREAM_DEFAULT_LIMIT = 3;
/** The most cards one page hands out (US-ENT-12, starting value). */
export const STREAM_MAX_LIMIT = 10;
/** The most cards the client may hold and name in `hold` (US-ENT-12, starting value). */
export const STREAM_HOLD_MAX = 30;
/** The longest Latin name in `hold` (US-ENT-12, the column limit of a species name). */
export const STREAM_HOLD_NAME_MAX = 200;

export interface StreamOptions {
  /** Cards on this page, 1 to `STREAM_MAX_LIMIT` (checked by `streamRequestOf`). */
  readonly limit: number;
  /** Latin names of the cards the client still holds, in stack order (at most `STREAM_HOLD_MAX`). */
  readonly hold: readonly string[];
  /** Only species of this light zone 2 to 4 (US-ENT-07). */
  readonly zone?: number;
}

/**
 * One answer of the stack. `more` is false when no candidate is left beyond the held cards and this page. `empty` names
 * the reason only when the account has no candidate at all; a page empty because every candidate is held has `null`.
 */
export interface SuggestionPage {
  readonly suggestions: readonly Suggestion[];
  readonly empty: NoSuggestions | null;
  /** Set when the request has a zone (US-ENT-07). */
  readonly zoneFilter: ZoneFilter | null;
  readonly more: boolean;
}

/** The stack reads the account's postponements and its recent Discover decisions from the port (US-ENT-12). */
export interface StreamDependencies extends SuggestionsDependencies {
  readonly postponements: PostponementStore;
}
