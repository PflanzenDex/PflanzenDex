import { ERROR_TEXTS } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./error-text.de.json";

/** Shown for a code the web app does not know; raw server text is never displayed (P-10, FR-QG-11). */
export const GENERIC_ERROR_TEXT = texts(table)("generic");

/** German text for a stable error code `<domain>.<reason>`; unknown codes get the generic text (DS-49). */
export function errorText(code: string | undefined): string {
  if (code !== undefined && Object.hasOwn(ERROR_TEXTS, code))
    return ERROR_TEXTS[code as keyof typeof ERROR_TEXTS];
  return GENERIC_ERROR_TEXT;
}

/**
 * The German text of a refusal (DS-49, P-10): by its error code, never the raw server text. The one code the web app
 * makes up itself (the server did not answer) carries its own German text. A key conflict says what is saved when the
 * repeat guard named it (`conflictText`, US-QS-03); without it, the text of its code says that the first entry is saved.
 */
export function refusalText(error: { code: string; text: string; conflictText?: string }): string {
  if (error.code === "network.not_reachable") return error.text;
  if (error.code === "idempotency.key_conflict" && error.conflictText) return error.conflictText;
  return errorText(error.code);
}

/** Shape of the web `ApiError`; its raw `text` is deliberately ignored (P-10). */
type ServerError = {
  text?: string;
  code: string;
  details?: readonly { field: string; code: string }[];
};
type SetError = (name: string, error: { type: string; message: string }) => void;

/**
 * Hands a server error to a form (DS-49): every `details` entry lands on its field, the main code on
 * `root.server` (shown by a form-level `FormMessage`). Pass react-hook-form's `setError`.
 */
export function applyServerError(error: ServerError, setError: SetError): void {
  for (const d of error.details ?? [])
    setError(d.field, { type: "server", message: errorText(d.code) });
  setError("root.server", { type: "server", message: errorText(error.code) });
}
