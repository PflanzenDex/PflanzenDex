// The optional note of a care log entry (US-WAC-07, US-VAR-07).
import { appError, failed, ok, type ErrorCode, type Result } from "../../kernel";

/**
 * A note is missing, or non-blank text within the limits after trimming (code points, not bytes). The log names the
 * code that refuses it.
 */
export function optionalNote(
  value: unknown,
  limits: { readonly min: number; readonly max: number },
  code: ErrorCode,
): Result<string | null> {
  if (value === undefined || value === null) return ok(null);
  const text = typeof value === "string" ? value.trim() : "";
  const length = [...text].length;
  if (length >= limits.min && length <= limits.max) return ok(text);
  return failed(appError(code, { details: [{ field: "note", code }] }));
}
