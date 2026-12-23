// The query of the stack (US-ENT-12): `limit` or `hold` switches a request from the deck mode to the stack. A request
// with neither keeps the deck contract (`null`); `deck` together with either is refused (`input.invalid`, field `deck`).
import { appError, failed, ok, type Result } from "../../../kernel";
import {
  STREAM_DEFAULT_LIMIT,
  STREAM_HOLD_MAX,
  STREAM_HOLD_NAME_MAX,
  STREAM_MAX_LIMIT,
} from "./types";

/** The raw query parameters as the route reads them; `undefined` = not sent. `hold` repeats once per held card. */
export interface StreamQuery {
  readonly deck?: string | undefined;
  readonly limit?: string | undefined;
  readonly hold?: readonly string[] | undefined;
}

export interface StreamRequest {
  readonly limit: number;
  /** The Latin names of the held cards, in stack order. */
  readonly hold: readonly string[];
}

const invalid = (field: string) =>
  failed(appError("input.invalid", { details: [{ field, code: "input.invalid" }] }));

function limitOf(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const limit = Number(raw);
  return limit >= 1 && limit <= STREAM_MAX_LIMIT ? limit : null;
}

/** At most 30 held names, each 1 to 200 characters (US-ENT-12, DM-ENT-03). */
const holdOk = (hold: readonly string[]): boolean =>
  hold.length <= STREAM_HOLD_MAX &&
  hold.every((name) => name.length >= 1 && name.length <= STREAM_HOLD_NAME_MAX);

/**
 * `null` when the request is a deck request; otherwise the stack request, or `input.invalid` naming the field (`deck`,
 * `limit` or `hold`). An empty `limit` or `hold` name is invalid, not a default.
 */
export function streamRequestOf(query: StreamQuery): Result<StreamRequest> | null {
  if (query.limit === undefined && query.hold === undefined) return null;
  if (query.deck !== undefined) return invalid("deck");
  const limit = query.limit === undefined ? STREAM_DEFAULT_LIMIT : limitOf(query.limit);
  if (limit === null) return invalid("limit");
  const hold = query.hold ?? [];
  return holdOk(hold) ? ok({ limit, hold: [...hold] }) : invalid("hold");
}
