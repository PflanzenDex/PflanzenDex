import { described, type ErrorDetail } from "../../kernel";
import { PHOTO_NAME_PATTERN } from "../measurements/types";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The object name of a measurement photo (`<uuid>.webp`), as the database stores it (US-WAC-08 restore). */
export function photoNameField(field: string) {
  const check = (value: unknown): string | ErrorDetail =>
    typeof value === "string" && PHOTO_NAME_PATTERN.test(value)
      ? value
      : { field, code: "input.invalid" };
  return described(check, { type: "string", pattern: PHOTO_NAME_PATTERN.source });
}

/** A real calendar date `YYYY-MM-DD` (no 30 February), as the user's local date (NFR-08). */
export function dateField(field: string) {
  const check = (value: unknown): string | ErrorDetail => {
    const share = typeof value === "string" ? DATE.exec(value) : null;
    if (share) {
      const [, j, m, t] = share.map(Number);
      const d = new Date(Date.UTC(j as number, (m as number) - 1, t as number));
      if (d.getUTCFullYear() === j && d.getUTCMonth() === (m as number) - 1 && d.getUTCDate() === t)
        return value as string;
    }
    return { field, code: "input.invalid" };
  };
  return described(check, { type: "string", format: "date" });
}

/**
 * A number on the grid of the step (0.5): without a grid the database would have to round silently (P-10). Its JSON
 * schema states the same bounds and grid, so an AI client's tool shows them (FR-KI-17).
 */
export function gridField(field: string, limits: { min: number; max: number }, step: number) {
  const check = (value: unknown): number | ErrorDetail =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= limits.min &&
    value <= limits.max &&
    Number.isInteger(value / step)
      ? value
      : { field, code: "input.invalid" };
  return described(check, {
    type: "number",
    minimum: limits.min,
    maximum: limits.max,
    multipleOf: step,
  });
}
