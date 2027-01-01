// The name of an AI client (US-KI-07, DM-KI-01, issue 3397). The client states the name itself over MCP (`clientInfo`), so
// it is untrusted: the app keeps it as bounded text and shows it as text only. A client that states no usable name is shown
// as `UNNAMED_AI_CLIENT`; its client id (a UUID for a dynamically registered client) is never a name.
import type { AiConnection, ConnectionDependencies } from "./connection";

/** The name of a connection whose client states no usable name (German, shown in the app). */
export const UNNAMED_AI_CLIENT = "Unbenannter KI-Client";

/** The column `client_name` holds at most 100 characters, counted as PostgreSQL counts them (code points). */
export const CLIENT_NAME_LIMIT = 100;

const MAX_MARKS = 3;
const UUID_SHAPED = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The first `n` code points of `text`; a surrogate pair is never cut. */
export const firstCodePoints = (text: string, n: number): string =>
  Array.from(text).slice(0, n).join("");

/** Only the first 512 UTF-16 units of an offered name are read (issue 3397): NFC is quadratic on long runs of marks. */
const RAW_LIMIT = 512;

/**
 * Turns an offered name into the name a connection keeps, or `null` when nothing usable is left. Strings only; the cut to
 * `RAW_LIMIT` comes first, so no later step sees the rest; Unicode NFC; newline, tab and the other whitespace controls
 * count as a space; control, format, line and paragraph separator characters, default-ignorable characters (such as the
 * Hangul filler) and lone surrogates are removed; a run of combining marks keeps three marks; whitespace collapses and the
 * text is trimmed; at most 100 code points. `null` for an empty text, a text without a letter or a digit, and a UUID.
 */
export function safeClientName(offered: unknown): string | null {
  if (typeof offered !== "string") return null;
  const text = offered
    .slice(0, RAW_LIMIT)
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
 * The unnamed text for a connection that still holds its client id as its name (the old fallback), or `undefined` when
 * the stored name stays. A real stored name is never replaced by the fallback.
 */
export function idNameReplacement(stored: string, clientId: string): string | undefined {
  const holdsId = stored === idAsName(clientId) && stored !== UNNAMED_AI_CLIENT;
  return holdsId ? UNNAMED_AI_CLIENT : undefined;
}

/** The name a client states about itself over MCP (`clientInfo`): its title, else its name. Untrusted. */
export interface StatedClientInfo {
  readonly title?: unknown;
  readonly name?: unknown;
}

/**
 * Keeps the name an AI client states about itself (US-KI-07, issue 3397): the title when it keeps a usable name, else the
 * name. The name is read only when the title gives nothing usable. Nothing is written when no usable name is stated or
 * when the stored name already is that name; the fallback is never written here.
 */
export async function nameByStatedClient(
  deps: ConnectionDependencies,
  userId: string,
  connection: AiConnection,
  clientInfo: StatedClientInfo | undefined,
): Promise<void> {
  const name =
    offeredName(clientInfo?.title, connection.clientId) ??
    offeredName(clientInfo?.name, connection.clientId);
  if (name === null || name === connection.clientName) return;
  await deps.connections.rename(userId, connection.id, name);
}
