// The query of the stream (US-ENT-12): `limit` and `cursor` switch a request from the deck mode to the stream. A request
// with neither keeps the deck contract (`null`); `deck` together with either is refused (US-ENT-12).
import { appError, failed, ok, type Result } from "../../../kernel";
import { decodeCursor } from "./cursor";
import { STREAM_DEFAULT_LIMIT, STREAM_MAX_LIMIT, type StreamCursor } from "./types";

/** The raw query parameters as the route reads them; `undefined` = not sent. */
export interface StreamQuery {
  readonly deck?: string | undefined;
  readonly limit?: string | undefined;
  readonly cursor?: string | undefined;
}

export interface StreamRequest {
  readonly limit: number;
  readonly cursor: StreamCursor | null;
}

const invalid = (field: string) =>
  failed(appError("input.invalid", { details: [{ field, code: "input.invalid" }] }));

function limitOf(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const limit = Number(raw);
  return limit >= 1 && limit <= STREAM_MAX_LIMIT ? limit : null;
}

/**
 * `null` when the request is a deck request; otherwise the stream request, or `input.invalid` naming the field (`deck`,
 * `limit` or `cursor`). An empty `limit` or `cursor` is invalid too, not a default.
 */
export function streamRequestOf(query: StreamQuery): Result<StreamRequest> | null {
  if (query.limit === undefined && query.cursor === undefined) return null;
  if (query.deck !== undefined) return invalid("deck");
  const limit = query.limit === undefined ? STREAM_DEFAULT_LIMIT : limitOf(query.limit);
  if (limit === null) return invalid("limit");
  if (query.cursor === undefined) return ok({ limit, cursor: null });
  const cursor = decodeCursor(query.cursor);
  return cursor === null ? invalid("cursor") : ok({ limit, cursor });
}
