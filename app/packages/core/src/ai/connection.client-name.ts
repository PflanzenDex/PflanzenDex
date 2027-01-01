// The name of an AI client (US-KI-07, DM-KI-01, issue 3397). The client declares the name itself, so it is untrusted: the
// app keeps it as bounded text and shows it as text only. A client that declares no usable name is shown as
// `UNNAMED_AI_CLIENT`; its client id (a UUID for a dynamically registered client) is never a name.

/** The name of a connection whose client declares no usable name (German, shown in the app). */
export const UNNAMED_AI_CLIENT = "Unbenannter KI-Client";

/** The column `client_name` holds at most 100 characters, counted as PostgreSQL counts them (code points). */
export const CLIENT_NAME_LIMIT = 100;

const MAX_MARKS = 3;
const UUID_SHAPED = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The first `n` code points of `text`; a surrogate pair is never cut. */
export const firstCodePoints = (text: string, n: number): string =>
  Array.from(text).slice(0, n).join("");

/**
 * Turns an offered name into the name a connection keeps, or `null` when nothing usable is left. Strings only; Unicode
 * NFC; newline, tab and the other whitespace controls count as a space; control, format, line and paragraph separator
 * characters, default-ignorable characters (such as the Hangul filler) and lone surrogates are removed; a run of
 * combining marks keeps three marks; whitespace collapses and the
 * text is trimmed; at most 100 code points. `null` for an empty text, a text without a letter or a digit, and a UUID.
 */
export function safeClientName(offered: unknown): string | null {
  if (typeof offered !== "string") return null;
  const text = offered
    .normalize("NFC")
    .replace(/[\t\n\v\f\r\u0085]/gu, " ")
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Default_Ignorable_Code_Point}]/gu, "")
    .replace(/\p{M}+/gu, (marks) => firstCodePoints(marks, MAX_MARKS))
    .replace(/\s+/gu, " ")
    .trim();
  const name = firstCodePoints(text, CLIENT_NAME_LIMIT).trim();
  if (name === "" || !/[\p{L}\p{N}]/u.test(name) || UUID_SHAPED.test(name)) return null;
  return name;
}

/** The client id as a name would look: its first 100 code points, which is what the stored fallback held. */
const idAsName = (clientId: string) => firstCodePoints(clientId, CLIENT_NAME_LIMIT);

/** The name an offered name gives a connection; the client id itself is no name, and neither is a refusal. */
export function offeredName(offered: unknown, clientId: string): string | null {
  const name = safeClientName(offered);
  return name === null || name === idAsName(clientId) ? null : name;
}

/**
 * The new name of an active connection on a call, or `undefined` when its stored name stays. A declared name that differs
 * from the stored one replaces it. A stored client id is replaced by the unnamed text; a real stored name is never replaced
 * by the fallback.
 */
export function renamedTo(stored: string, clientId: string, offered: unknown): string | undefined {
  const name = offeredName(offered, clientId);
  if (name !== null) return name === stored ? undefined : name;
  const onlyId = stored === idAsName(clientId) && stored !== UNNAMED_AI_CLIENT;
  return onlyId ? UNNAMED_AI_CLIENT : undefined;
}
