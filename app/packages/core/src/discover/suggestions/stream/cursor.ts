// The cursor of the stream (US-ENT-12) on the wire: `<day>.<zone>.<position>`, for example `2026-12-23.2.14`, the zone
// `-` when the request has none. The client treats it as opaque and passes it back; `decodeCursor` checks every field,
// so a forged or old cursor is refused with `input.invalid` (P-03), never read as a different place by accident.
import { ZONE_FILTER_MAX, ZONE_FILTER_MIN } from "../types";
import type { StreamCursor } from "./types";

/** A stream of two rounds over a catalog never gets this long; a larger position is a forged cursor. */
const POSITION_MAX = 1_000_000;
const WIRE = /^(\d{4}-\d{2}-\d{2})\.(-|[1-9])\.(0|[1-9]\d{0,6})$/;

export function encodeCursor(cursor: StreamCursor): string {
  return `${cursor.day}.${cursor.zone ?? "-"}.${cursor.position}`;
}

/** Parses the wire form; `null` for anything that is not a cursor of this form, a zone outside 2 to 4 included. */
export function decodeCursor(raw: string): StreamCursor | null {
  const match = WIRE.exec(raw);
  if (!match) return null;
  const [, day, zoneText, positionText] = match;
  const zone = zoneText === "-" ? null : Number(zoneText);
  const position = Number(positionText);
  if (day === undefined || position > POSITION_MAX) return null;
  if (zone !== null && (zone < ZONE_FILTER_MIN || zone > ZONE_FILTER_MAX)) return null;
  return { day, zone, position };
}
