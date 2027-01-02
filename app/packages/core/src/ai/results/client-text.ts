// The text an AI client puts into a draft (US-KI-09, KI-R3): the keeper decides by reading it, so it carries no character
// that hides or reorders what the inbox shows, and a draft holds only the fields that adopting writes.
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

/** The most field names one refusal names; more unknown fields are still refused, the answer stops listing them (API body check). */
const MAX_REFUSED_FIELDS = 20;
/** The longest field name a refusal repeats, in characters; a longer name is cut and ends with an ellipsis. */
const MAX_FIELD_NAME = 64;

/** A field name as the refusal repeats it: readable, and at most `MAX_FIELD_NAME` characters, the last one an ellipsis. */
function shortName(name: string): string {
  const chars = [...readableText(name)];
  return chars.length > MAX_FIELD_NAME
    ? `${chars.slice(0, MAX_FIELD_NAME - 1).join("")}…`
    : chars.join("");
}

/**
 * Refuses a content with a field its type does not take (US-KI-09, issue 3540): a key the check does not declare, or a field
 * the server sets itself (`serverSet`, such as `aiSuggestion`). `shape()` returns every declared field as a key, so the
 * declared fields are the keys of the checked value. Nothing is dropped and nothing is stored (P-03); the refusal names the
 * fields (P-10).
 */
export function checkKnownFields(
  raw: unknown,
  checked: unknown,
  serverSet: readonly string[] = [],
): Result<null> {
  const declared = new Set(
    Object.keys((checked ?? {}) as object).filter((name) => !serverSet.includes(name)),
  );
  const unknown =
    typeof raw === "object" && raw !== null
      ? Object.keys(raw).filter((name) => !declared.has(name))
      : [];
  return unknown.length === 0
    ? ok(null)
    : failed(
        appError("input.invalid", {
          details: unknown
            .slice(0, MAX_REFUSED_FIELDS)
            .map((field) => ({ field: shortName(field), code: "input.invalid" })),
        }),
      );
}
