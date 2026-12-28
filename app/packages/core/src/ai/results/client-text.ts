// The text an AI client puts into a draft (US-KI-09, KI-R3): the keeper decides by reading it, so it carries no character
// that hides or reorders what the inbox shows, and a draft stores only the fields that adopting writes.
import { appError, failed, ok, type Result } from "../../kernel";

/** Control characters except tab and line break, line separators, and the marks that turn the reading direction. */
const HIDDEN = /(?![\t\n\r])[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u;

/** One readable line: without those characters, any white space a single space. For drafts stored before the check. */
export const readableText = (text: string): string =>
  [...text]
    .filter((c) => !HIDDEN.test(c))
    .join("")
    .replace(/[\t\n\r ]+/g, " ");

function holdsHidden(value: unknown): boolean {
  if (typeof value === "string") return HIDDEN.test(value);
  return typeof value === "object" && value !== null && Object.values(value).some(holdsHidden);
}

/** Refuses a draft whose text holds such a character; the error names the field, nothing is corrected (P-03). */
export function checkClientText(fields: Readonly<Record<string, unknown>>): Result<null> {
  const field = Object.keys(fields).find((name) => holdsHidden(fields[name]));
  return field === undefined
    ? ok(null)
    : failed(appError("input.invalid", { details: [{ field, code: "input.invalid" }] }));
}

/**
 * The delivered content without the fields the operation does not know: `shape` drops them on adoption, so a stored one
 * would show the keeper a value that is never written. The known fields stay as delivered.
 */
export function knownFields(raw: unknown, checked: unknown): Readonly<Record<string, unknown>> {
  const known = (checked ?? {}) as object;
  return Object.fromEntries(
    Object.entries((raw ?? {}) as object).filter(([name]) => Object.hasOwn(known, name)),
  );
}
