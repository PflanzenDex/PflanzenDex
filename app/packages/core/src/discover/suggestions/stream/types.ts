// Types of the continuous stack (US-ENT-12): the page, its cursor and the port for today's Discover decisions.
import type { NoSuggestions, Suggestion, SuggestionsDependencies, ZoneFilter } from "../types";

/** Cards per page when the request gives no limit (US-ENT-12 buffer of three, starting value). */
export const STREAM_DEFAULT_LIMIT = 3;
/** The most cards one page hands out (US-ENT-12, starting value). */
export const STREAM_MAX_LIMIT = 10;

/**
 * The place in the day's stream: the local day it belongs to, the light zone filter it was made with (`null` = none)
 * and the position of the next card to look at. A cursor of another day or zone starts at the beginning of today's
 * selection. The client only passes it back; the wire form is `encodeCursor` in `cursor.ts`.
 */
export interface StreamCursor {
  readonly day: string;
  readonly zone: number | null;
  readonly position: number;
}

export interface StreamOptions {
  /** Cards on this page, 1 to `STREAM_MAX_LIMIT` (checked by `streamRequestOf`). */
  readonly limit: number;
  /** The cursor the client holds; `null` = the first page of the day. */
  readonly cursor: StreamCursor | null;
  /** Only species of this light zone 2 to 4 (US-ENT-07). */
  readonly zone?: number;
}

/**
 * One page of the stream. The client dedupes the cards it holds: the second round of the stream (US-ENT-12) can show a
 * species again, and a page that crosses from the first round into the second can show it twice.
 */
export interface SuggestionPage {
  readonly suggestions: readonly Suggestion[];
  /** Set exactly when the page has no card (P-09). */
  readonly empty: NoSuggestions | null;
  /** Set when the request has a zone (US-ENT-07). */
  readonly zoneFilter: ZoneFilter | null;
  /** The cursor of the next page; `null` when no undecided card is left (no empty follow-up page). */
  readonly nextCursor: string | null;
}

/**
 * The wishes that joined the stream of an account on `date` (US-ENT-12): today's Discover decisions and the plant wishes
 * created that day in `timeZone`, from any source. Their names stay out of the order of the day.
 */
export interface DecidedToday {
  addedOn(userId: string, date: string, timeZone: string): Promise<readonly string[]>;
}

/** The stream needs the decisions port: without it the order of the day cannot stay fixed (P-04, US-ENT-12). */
export interface StreamDependencies extends SuggestionsDependencies {
  readonly decisions: DecidedToday;
}
