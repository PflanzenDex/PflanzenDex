import type { ErrorCode } from "@pflanzendex/core";

// HTTP status of the care error codes: measurements (US-WAC-08, US-WAC-06), the leaf log (US-WAC-07) and the
// variegation events (US-VAR-07). Spread into the table in error-http.ts.
export const CARE_STATUS: Partial<Record<ErrorCode, 400 | 404 | 409>> = {
  "measurement.exists": 409,
  "measurement.not_found": 404,
  "measurement.photo_not_found": 404,
  "measurement.photo_exists": 409,
  "leaf.not_found": 404,
  "leaf.date_in_future": 400,
  "leaf.size_invalid": 400,
  "leaf.note_invalid": 400,
  "variegation.not_variegated": 409,
  "variegation.date_in_future": 400,
  "variegation.note_invalid": 400,
  "variegation.not_found": 404,
  "variegation.photo_exists": 409,
  "variegation.photo_not_found": 404,
};
